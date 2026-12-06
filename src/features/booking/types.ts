import type { ChargeCurrency } from "./charge";
import type { PriceBreakdown } from "./rules";

// Shapes the booking routes return and the app reads. Dates are "YYYY-MM-DD"; money is minor units.

export interface ChargeSummary {
  amountMinor: number;
  currency: ChargeCurrency;
}

export interface QuoteResponse {
  available: boolean;
  nights: number;
  /** Always USD cents: the stay's own price. */
  breakdown: PriceBreakdown;
  /** What the guest would actually pay (USD, or INR at the server's fixed rate). */
  charge: ChargeSummary;
}

export interface BlockedRange {
  checkIn: string;
  checkOut: string;
}

export interface AvailabilityResponse {
  ranges: BlockedRange[];
}

export interface CheckoutResponse {
  holdId: string;
  orderId: string;
  /** Razorpay's public key id, safe to hand to the app. */
  keyId: string;
  amountMinor: number;
  currency: ChargeCurrency;
  expiresAt: string;
}

export interface BookingSummary {
  id: string;
  stayId: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  amountMinor: number;
  currency: ChargeCurrency;
  createdAt: string;
}

export interface VerifyResponse {
  booking: BookingSummary;
}

export type BookingErrorCode =
  | "dates_unavailable"
  | "dates_unavailable_refunded"
  | "refund_pending"
  | "hold_expired"
  | "payment_unverified"
  | "stay_not_found"
  | "forbidden"
  | "bad_request"
  | "unauthorized"
  | "too_many_requests"
  | "unavailable"
  | "unexpected";
