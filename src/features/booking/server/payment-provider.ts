import type { ChargeCurrency } from "../charge";

// Server only. The booking rules talk to this interface and never to a provider directly, so
// swapping Razorpay for Stripe later means one new adapter, not new booking logic.

export interface CreatedOrder {
  orderId: string;
  /** Public key the app needs to open the payment sheet. */
  keyId: string;
}

export interface PaymentFacts {
  orderId: string;
  paymentId: string;
  amountMinor: number;
  currency: ChargeCurrency;
}

/** `refundedPaymentId` is set when the signature is good and the payment belongs to the order but the provider already refunded it. */
export type PaymentCheck = { ok: true; payment: PaymentFacts } | { ok: false; refundedPaymentId?: string };

export interface WebhookEvent {
  eventId: string;
  type: string;
  /** Present only when the event says money was actually captured. */
  captured: PaymentFacts | null;
  orderId: string | null;
}

export interface PaymentProvider {
  /** Public key the app needs to open the payment sheet. */
  publicKeyId(): string;
  createOrder(input: { amountMinor: number; currency: ChargeCurrency; receipt: string; notes: Record<string, string> }): Promise<CreatedOrder>;
  /** Checks the app-supplied signature, then asks the provider itself whether the payment is captured. */
  verifyPayment(input: { orderId: string; paymentId: string; signature: string }): Promise<PaymentCheck>;
  /** Null when the signature does not match the raw body. */
  parseWebhook(rawBody: string, signature: string, eventId: string): Promise<WebhookEvent | null>;
  refund(paymentId: string, amountMinor: number): Promise<void>;
}
