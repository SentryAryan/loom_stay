import type { BookingErrorCode } from "./types";

// Plain-language text for the short codes the booking routes return. Never provider or server text.
const MESSAGES: Record<string, string> = {
  dates_unavailable: "Those dates were just taken. Please pick other dates.",
  dates_unavailable_refunded: "Those dates were taken before your payment finished. You have been refunded in full.",
  refund_pending: "We could not complete this booking, and the refund has not gone through yet. Press Check again and we will retry it.",
  idempotency_conflict: "Something changed while you were paying. Please review your booking again.",
  amount_too_high: "This total is above the online payment limit for now. Please choose fewer nights.",
  hold_expired: "Your hold on these dates ran out. Please start the payment again.",
  payment_unverified: "We could not confirm your payment yet.",
  stay_not_found: "We couldn't find this stay.",
  below_min_nights: "This stay needs a longer visit. Please pick more nights.",
  above_max_nights: "Stays can be at most 30 nights.",
  in_the_past: "Please pick dates from today onward.",
  too_far_ahead: "Dates can be booked up to a year ahead.",
  too_many_guests: "That is more guests than this stay sleeps.",
  invalid_guests: "Please choose how many guests are coming.",
  invalid_dates: "Please pick a check-in and a check-out date.",
  too_many_requests: "Too many tries. Wait a moment and try again.",
  network: "We couldn't reach Loom Stay. Check your connection and try again.",
  unavailable: "Booking isn't available right now. Please try again later.",
};

export function bookingMessage(code: BookingErrorCode | "network" | string): string {
  return MESSAGES[code] ?? "Something went wrong. Please try again.";
}
