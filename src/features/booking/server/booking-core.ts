import { ApiError } from "../../stays/server/api-guard";

import { toChargeAmount, type ChargeConfig } from "../charge";
import { computePrice, validateStay, type BookingRequest, type PriceBreakdown } from "../rules";
import type { AvailabilityResponse, BookingSummary, CheckoutResponse, QuoteResponse } from "../types";
import type { CheckoutBody, QuoteBody, VerifyBody } from "../schemas";
import type { bookingStore } from "./booking-store";
import type { PaymentFacts, PaymentProvider } from "./payment-provider";
import type { StayPricing } from "./stay-pricing-server";

// Server only. The booking rules, with every outside thing (database, payment provider, Sanity,
// clock) passed in, so the tests can run all of it against fakes. The rules this file enforces:
//  - the price is computed here, from Sanity, never taken from the app;
//  - a booking row only ever comes from `store.confirm`, after the provider says the money is in;
//  - a payment that cannot become a booking (nights taken, amount differs) is refunded.

export interface BookingDeps {
  store: typeof bookingStore;
  provider: PaymentProvider;
  getPricing(stayId: string): Promise<StayPricing>;
  chargeConfig(): ChargeConfig;
  today(): string;
  now(): number;
  holdMinutes: number;
}

interface Prepared {
  nights: number;
  breakdown: PriceBreakdown;
  charge: { amountMinor: number; currency: "USD" | "INR" };
}

type Settlement = { kind: "booked"; bookingId: string } | { kind: "refunded" } | { kind: "refund_pending" } | { kind: "unknown" };

const REFUND_OUTCOMES = new Set(["dates_taken", "amount_mismatch", "owner_deleted", "duplicate_payment"]);

export function createBookingCore(deps: BookingDeps) {
  async function prepare(body: BookingRequest & { stayId: string }): Promise<Prepared> {
    const pricing = await deps.getPricing(body.stayId);
    const check = validateStay(body, pricing, deps.today());
    if (!check.ok) throw new ApiError(400, check.code);
    const breakdown = computePrice({ nightlyPrice: pricing.nightlyPrice, cleaningFee: pricing.cleaningFee, nights: check.nights });
    let charge;
    try {
      const config = deps.chargeConfig();
      charge = toChargeAmount(breakdown.totalMinor, config);
      if (config.maxMinor !== undefined && charge.amountMinor > config.maxMinor) throw new ApiError(400, "amount_too_high");
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, "unavailable");
    }
    return { nights: check.nights, breakdown, charge };
  }

  /** Gives the money back once. A repeated webhook or retry does not refund again, and a failed refund
   * is written down as pending, and the webhook then answers 503 so Razorpay delivers it again. */
  async function refundOnce(payment: PaymentFacts, reason: string): Promise<Settlement> {
    const doneKey = `refunded:${payment.paymentId}`;
    if (await deps.store.hasEvent(doneKey)) return { kind: "refunded" };
    try {
      await deps.provider.refund(payment.paymentId, payment.amountMinor);
    } catch {
      await deps.store.recordEvent({
        eventId: `refund_pending:${payment.paymentId}`,
        orderId: payment.orderId,
        type: "refund",
        outcome: "refund_pending",
        payload: { reason, payment },
      });
      return { kind: "refund_pending" };
    }
    await deps.store.recordEvent({ eventId: doneKey, orderId: payment.orderId, type: "refund", outcome: "refunded", payload: { reason, payment } });
    return { kind: "refunded" };
  }

  /** Turns a provider-confirmed payment into a booking, or refunds it when it cannot become one. */
  async function settle(payment: PaymentFacts): Promise<Settlement> {
    const result = await deps.store.confirm(payment);
    if ((result.outcome === "confirmed" || result.outcome === "already_confirmed") && result.bookingId) {
      return { kind: "booked", bookingId: result.bookingId };
    }
    if (REFUND_OUTCOMES.has(result.outcome)) return refundOnce(payment, result.outcome);
    return { kind: "unknown" };
  }

  return {
    async quote(userId: string, body: QuoteBody): Promise<QuoteResponse> {
      const prepared = await prepare(body);
      const blocked = await deps.store.blockedRanges(body.stayId, body.checkIn, body.checkOut, userId);
      return { available: blocked.length === 0, nights: prepared.nights, breakdown: prepared.breakdown, charge: prepared.charge };
    },

    async availability(userId: string, stayId: string, from: string, to: string): Promise<AvailabilityResponse> {
      return { ranges: await deps.store.blockedRanges(stayId, from, to, userId) };
    },

    async checkout(userId: string, body: CheckoutBody, idempotencyKey: string): Promise<CheckoutResponse> {
      const prepared = await prepare(body);
      const holdId = await deps.store.createHold({
        userId,
        propertyId: body.stayId,
        checkIn: body.checkIn,
        checkOut: body.checkOut,
        guests: body.guests,
        amountMinor: prepared.charge.amountMinor,
        currency: prepared.charge.currency,
        breakdown: prepared.breakdown,
        idempotencyKey,
        holdMinutes: deps.holdMinutes,
      });
      let hold = await deps.store.getHold(holdId);
      if (!hold || hold.userId !== userId) throw new ApiError(502, "unavailable");
      // A reused key must describe the same stay: never hand back an order for other dates or another price.
      const sameRequest =
        hold.propertyId === body.stayId && hold.checkIn === body.checkIn && hold.checkOut === body.checkOut && hold.guests === body.guests &&
        hold.amountMinor === prepared.charge.amountMinor && hold.currency === prepared.charge.currency;
      if (!sameRequest) throw new ApiError(409, "idempotency_conflict");
      if (Date.parse(hold.expiresAt) <= deps.now()) throw new ApiError(409, "hold_expired");

      if (!hold.providerOrderId) {
        const order = await deps.provider.createOrder({
          amountMinor: hold.amountMinor,
          currency: hold.currency,
          receipt: hold.id,
          notes: { stay_id: hold.propertyId, hold_id: hold.id },
        });
        // If a parallel request with the same key attached its order first, that one wins.
        if (!(await deps.store.attachOrder(hold.id, order.orderId))) hold = (await deps.store.getHold(hold.id)) ?? hold;
        else hold = { ...hold, providerOrderId: order.orderId };
      }
      if (!hold.providerOrderId) throw new ApiError(502, "unavailable");
      return {
        holdId: hold.id,
        orderId: hold.providerOrderId,
        keyId: deps.provider.publicKeyId(),
        amountMinor: hold.amountMinor,
        currency: hold.currency,
        expiresAt: hold.expiresAt,
      };
    },

    /** The app says the sheet finished. Nothing is trusted until the provider confirms it. */
    async verify(userId: string, body: VerifyBody): Promise<BookingSummary> {
      const hold = await deps.store.getHoldByOrder(body.orderId);
      if (!hold) throw new ApiError(400, "payment_unverified");
      if (hold.userId !== userId) throw new ApiError(403, "forbidden");
      const check = await deps.provider.verifyPayment(body);
      if (!check.ok) {
        // The webhook may have refunded this payment before the app asked. Only our own refund record
        // counts: a payment refunded by hand elsewhere is simply unverified.
        if (check.refundedPaymentId && (await deps.store.hasEvent(`refunded:${check.refundedPaymentId}`))) {
          throw new ApiError(409, "dates_unavailable_refunded");
        }
        throw new ApiError(400, "payment_unverified");
      }
      const settlement = await settle(check.payment);
      if (settlement.kind === "refunded") throw new ApiError(409, "dates_unavailable_refunded");
      if (settlement.kind === "refund_pending") throw new ApiError(409, "refund_pending");
      if (settlement.kind === "unknown") throw new ApiError(400, "payment_unverified");
      const booking = await deps.store.getBooking(settlement.bookingId);
      if (!booking) throw new ApiError(502, "unavailable");
      const { userId: _owner, ...summary } = booking;
      return summary;
    },

    /** The provider says money moved. Works with no guest present, so a closed app still gets its booking. */
    async webhook(rawBody: string, signature: string, eventId: string): Promise<{ handled: boolean }> {
      const event = await deps.provider.parseWebhook(rawBody, signature, eventId);
      if (!event) throw new ApiError(400, "bad_request");
      const settlement = event.captured ? await settle(event.captured) : null;
      // Only facts we need, never the provider's full payload (it carries card and contact details).
      await deps.store.recordEvent({
        eventId: event.eventId,
        orderId: event.orderId,
        type: event.type,
        outcome: settlement?.kind ?? "ignored",
        payload: { type: event.type, captured: event.captured },
      });
      // A refund that failed must be delivered again: a non-2xx answer makes Razorpay retry.
      if (settlement?.kind === "refund_pending") throw new ApiError(503, "unavailable");
      return { handled: settlement !== null };
    },
  };
}

export type BookingCore = ReturnType<typeof createBookingCore>;
