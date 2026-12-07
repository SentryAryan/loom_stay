import { ApiError } from "../../stays/server/api-guard";

import type { ChargeCurrency } from "../charge";
import type { PaymentFacts, PaymentProvider, WebhookEvent } from "./payment-provider";
import { hmacSha256Hex, safeEqual } from "./signatures";

// Server only. Razorpay's REST API over plain fetch (the Node SDK is not needed, and EAS Hosting is
// not plain Node). Test keys (rzp_test_...) move no real money.

const BASE_URL = "https://api.razorpay.com/v1";
const TIMEOUT_MS = 15_000;

interface RazorpayEnv {
  keyId: string;
  keySecret: string;
  webhookSecret: string | undefined;
}

function readEnv(): RazorpayEnv {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) throw new ApiError(503, "unavailable");
  return { keyId, keySecret, webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET };
}

interface RazorpayPayment {
  id?: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  status?: string;
}

function asCurrency(value: unknown): ChargeCurrency | null {
  return value === "USD" || value === "INR" ? value : null;
}

function toFacts(payment: RazorpayPayment | undefined): PaymentFacts | null {
  const currency = asCurrency(payment?.currency);
  if (!payment || !payment.id || !payment.order_id || !Number.isInteger(payment.amount) || !currency) return null;
  return { orderId: payment.order_id, paymentId: payment.id, amountMinor: payment.amount as number, currency };
}

async function call<T>(env: RazorpayEnv, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${btoa(`${env.keyId}:${env.keySecret}`)}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(502, "unavailable");
  }
  if (!res.ok) {
    // Status only: the body can echo request details.
    console.warn("razorpay: responded", res.status, method, path.replace(/\/pay_[A-Za-z0-9]+/, "/pay_*"));
    throw new ApiError(502, "unavailable");
  }
  return (await res.json()) as T;
}

export const razorpayProvider: PaymentProvider = {
  publicKeyId() {
    return readEnv().keyId;
  },

  async createOrder({ amountMinor, currency, receipt, notes }) {
    const env = readEnv();
    const order = await call<{ id?: string }>(env, "POST", "/orders", { amount: amountMinor, currency, receipt, notes });
    if (!order.id) throw new ApiError(502, "unavailable");
    return { orderId: order.id, keyId: env.keyId };
  },

  async verifyPayment({ orderId, paymentId, signature }) {
    const env = readEnv();
    const expected = await hmacSha256Hex(env.keySecret, `${orderId}|${paymentId}`);
    if (!safeEqual(expected, signature)) return { ok: false };

    // The signature only says the sheet finished; the provider says whether the money is there.
    // A payment Razorpay does not know (or cannot return) is simply not verified: the guest can check
    // again, and the webhook confirms real payments on its own.
    let payment: RazorpayPayment;
    try {
      payment = await call<RazorpayPayment>(env, "GET", `/payments/${paymentId}`);
    } catch {
      return { ok: false };
    }
    if (payment.order_id !== orderId) return { ok: false };
    // Already refunded: not a paid booking, but the core can tell the guest if we did the refund.
    if (payment.status === "refunded") return { ok: false, refundedPaymentId: paymentId };
    if (payment.status === "authorized" && Number.isInteger(payment.amount)) {
      payment = await call<RazorpayPayment>(env, "POST", `/payments/${paymentId}/capture`, {
        amount: payment.amount,
        currency: payment.currency,
      });
    }
    if (payment.status !== "captured") return { ok: false };
    const facts = toFacts(payment);
    return facts && facts.orderId === orderId && facts.paymentId === paymentId ? { ok: true, payment: facts } : { ok: false };
  },

  async parseWebhook(rawBody, signature, eventId): Promise<WebhookEvent | null> {
    const secret = readEnv().webhookSecret;
    if (!secret) throw new ApiError(503, "unavailable");
    const expected = await hmacSha256Hex(secret, rawBody);
    if (!safeEqual(expected, signature)) return null;

    let event: { event?: string; payload?: { payment?: { entity?: RazorpayPayment }; order?: { entity?: { id?: string } } } };
    try {
      event = JSON.parse(rawBody);
    } catch {
      return null;
    }
    const type = typeof event.event === "string" ? event.event : "unknown";
    const payment = event.payload?.payment?.entity;
    const captured = (type === "payment.captured" || type === "order.paid") && payment?.status === "captured" ? toFacts(payment) : null;
    return { eventId, type, captured, orderId: payment?.order_id ?? event.payload?.order?.entity?.id ?? null };
  },

  async refund(paymentId, amountMinor) {
    await call(readEnv(), "POST", `/payments/${paymentId}/refund`, { amount: amountMinor, speed: "normal" });
  },
};
