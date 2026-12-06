import { useAuth } from "@clerk/expo";
import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useRef, useState } from "react";

import { posthog } from "@/config/posthog";
import type { StayDetails } from "@/features/stay-details/sanity-stay-details";
import { useThemeColors } from "@/theme";

import { bookingClient } from "./booking-client";
import { addDays, applyTap, blockedNightSet, rangeIsComplete, todayIso, type Selection } from "./calendar-model";
import { bookingMessage } from "./messages";
import { openPaymentSheet } from "./open-payment-sheet";
import { HOLD_MINUTES, MAX_ADVANCE_DAYS } from "./rules";
import type { VerifyBody } from "./schemas";
import type { BlockedRange, BookingSummary, QuoteResponse } from "./types";

// The booking screen's state machine. Dates -> review (server quote) -> paying (hold + sheet) ->
// confirming (server asks the provider) -> done. Nothing here decides a price or a booking: the
// app only asks, and shows what the server answers.

export type BookingStep = "dates" | "review" | "paying" | "confirming" | "done";

export function useBookingFlow(stay: StayDetails, source: string) {
  const { getToken } = useAuth();
  const colors = useThemeColors();
  const [step, setStep] = useState<BookingStep>("dates");
  const [selection, setSelection] = useState<Selection>({ checkIn: null, checkOut: null });
  const [guests, setGuests] = useState(1);
  const [ranges, setRanges] = useState<BlockedRange[]>([]);
  const [availabilityFailed, setAvailabilityFailed] = useState(false);
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [booking, setBooking] = useState<BookingSummary | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  // Set once the sheet reports a payment, so "Try again" re-asks the server instead of charging twice.
  const paidRef = useRef<VerifyBody | null>(null);
  // One checkout key per reviewed stay: a retry after a network error reuses the same hold and order.
  const checkoutKeyRef = useRef<{ stay: string; key: string } | null>(null);
  const [hasUnconfirmedPayment, setHasUnconfirmedPayment] = useState(false);

  const loadAvailability = useCallback(
    async (signal?: AbortSignal) => {
      const from = todayIso();
      const result = await bookingClient.availability(getToken, stay.id, from, addDays(from, MAX_ADVANCE_DAYS), signal);
      if (result.ok) {
        setRanges(result.data.ranges);
        setAvailabilityFailed(false);
      } else if (!signal?.aborted) {
        setAvailabilityFailed(true);
      }
    },
    [getToken, stay.id],
  );

  useEffect(() => {
    const controller = new AbortController();
    const from = todayIso();
    void bookingClient.availability(getToken, stay.id, from, addDays(from, MAX_ADVANCE_DAYS), controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) setRanges(result.data.ranges);
      else setAvailabilityFailed(true);
    });
    posthog?.capture("booking_started", { stay_id: stay.id, source });
    return () => controller.abort();
  }, [getToken, stay.id, source]);

  const blocked = blockedNightSet(ranges);

  const tapDay = useCallback(
    (date: string) => {
      setNotice(null);
      setSelection((current) => applyTap(current, date, { today: todayIso(), blocked: blockedNightSet(ranges), minNights: stay.minNights }));
    },
    [ranges, stay.minNights],
  );

  const changeGuests = useCallback(
    (delta: number) => setGuests((current) => Math.min(stay.maxGuests, Math.max(1, current + delta))),
    [stay.maxGuests],
  );

  const backToDates = useCallback(
    (message: string | null) => {
      setNotice(message);
      setQuote(null);
      setStep("dates");
      void loadAvailability();
    },
    [loadAvailability],
  );

  const goToReview = useCallback(async () => {
    if (!rangeIsComplete(selection)) return;
    setIsBusy(true);
    setNotice(null);
    const result = await bookingClient.quote(getToken, { stayId: stay.id, ...selection, guests });
    setIsBusy(false);
    if (!result.ok) {
      posthog?.capture("booking_quote_failed", { stay_id: stay.id, reason: result.code });
      setNotice(bookingMessage(result.code));
      return;
    }
    if (!result.data.available) {
      void loadAvailability();
      setSelection({ checkIn: null, checkOut: null });
      setNotice(bookingMessage("dates_unavailable"));
      return;
    }
    setQuote(result.data);
    setStep("review");
  }, [getToken, guests, loadAvailability, selection, stay.id]);

  const confirmPayment = useCallback(
    async (payment: VerifyBody) => {
      setStep("confirming");
      setIsBusy(true);
      const result = await bookingClient.verify(getToken, payment);
      setIsBusy(false);
      if (result.ok) {
        paidRef.current = null;
        setHasUnconfirmedPayment(false);
        setBooking(result.data.booking);
        setStep("done");
        posthog?.capture("booking_confirmed", { stay_id: stay.id });
        return;
      }
      if (result.code === "dates_unavailable_refunded") {
        paidRef.current = null;
        setHasUnconfirmedPayment(false);
        posthog?.capture("booking_orphan_refunded", { stay_id: stay.id });
        backToDates(bookingMessage(result.code));
        return;
      }
      // refund_pending: the refund did not go through yet. Keep the payment so "Check again" retries it.
      // Paid but not confirmed yet (network, or the provider is slow): keep the payment so the guest can re-ask.
      paidRef.current = payment;
      setHasUnconfirmedPayment(true);
      setNotice(bookingMessage(result.code));
    },
    [backToDates, getToken, stay.id],
  );

  const retryConfirmation = useCallback(() => {
    if (paidRef.current) void confirmPayment(paidRef.current);
  }, [confirmPayment]);

  const pay = useCallback(async () => {
    if (!rangeIsComplete(selection) || !quote) return;
    setIsBusy(true);
    setNotice(null);
    const stayKey = `${stay.id}|${selection.checkIn}|${selection.checkOut}|${guests}`;
    if (checkoutKeyRef.current?.stay !== stayKey) checkoutKeyRef.current = { stay: stayKey, key: randomUUID() };
    const checkout = await bookingClient.checkout(getToken, { stayId: stay.id, ...selection, guests }, checkoutKeyRef.current.key);
    if (!checkout.ok) {
      setIsBusy(false);
      posthog?.capture("booking_payment_failed", { stay_id: stay.id, reason: checkout.code });
      if (checkout.code === "dates_unavailable") {
        setSelection({ checkIn: null, checkOut: null });
        backToDates(bookingMessage(checkout.code));
      } else {
        setNotice(bookingMessage(checkout.code));
      }
      return;
    }

    // The server prices again at checkout. If it no longer matches what the guest reviewed, ask them to look again.
    if (checkout.data.amountMinor !== quote.charge.amountMinor || checkout.data.currency !== quote.charge.currency) {
      setIsBusy(false);
      backToDates("The price changed while you were reviewing. Please review it again.");
      return;
    }

    setStep("paying");
    posthog?.capture("booking_payment_opened", { stay_id: stay.id });
    const sheet = await openPaymentSheet({
      keyId: checkout.data.keyId,
      orderId: checkout.data.orderId,
      amountMinor: checkout.data.amountMinor,
      currency: checkout.data.currency,
      description: `${stay.title}, ${quote.nights} ${quote.nights === 1 ? "night" : "nights"}`.slice(0, 250),
      themeColor: colors.primaryContainer,
    });
    setIsBusy(false);

    if (sheet.status === "paid") {
      await confirmPayment({ orderId: sheet.orderId, paymentId: sheet.paymentId, signature: sheet.signature });
      return;
    }
    setStep("review");
    if (sheet.status === "cancelled") {
      setNotice(`Payment cancelled. Your dates are held for ${HOLD_MINUTES} minutes.`);
      return;
    }
    posthog?.capture("booking_payment_failed", { stay_id: stay.id, reason: sheet.status });
    setNotice(sheet.status === "unavailable" ? "Payments aren't available in this build yet." : "The payment did not complete. If you were charged, your booking will appear in Trips; otherwise nothing was taken.");
  }, [backToDates, colors.primaryContainer, confirmPayment, getToken, guests, quote, selection, stay.id, stay.title]);

  return {
    step,
    selection,
    guests,
    blocked,
    quote,
    notice,
    booking,
    isBusy,
    availabilityFailed,
    retryAvailability: () => void loadAvailability(),
    hasUnconfirmedPayment,
    tapDay,
    changeGuests,
    goToReview,
    backToDates: () => backToDates(null),
    pay,
    retryConfirmation,
  };
}
