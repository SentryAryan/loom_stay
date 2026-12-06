import { apiUrl } from "../stays/api-url";
import type { CheckoutBody, QuoteBody, VerifyBody } from "./schemas";
import type { AvailabilityResponse, BookingErrorCode, BookingSummary, CheckoutResponse, QuoteResponse, VerifyResponse } from "./types";

// The app's side of the booking routes. Every call carries the Clerk token; a failure comes back as a
// short code (the server's, or "network"), never as text from the server or the payment provider.

type GetToken = () => Promise<string | null>;
export type BookingCallResult<T> = { ok: true; data: T } | { ok: false; code: BookingErrorCode | "network" };

async function call<T>(
  getToken: GetToken,
  method: "GET" | "POST",
  path: string,
  options: { body?: object; headers?: Record<string, string>; signal?: AbortSignal } = {},
): Promise<BookingCallResult<T>> {
  const url = apiUrl(path);
  if (!url) return { ok: false, code: "unavailable" };
  try {
    const token = await getToken();
    if (!token) return { ok: false, code: "unauthorized" };
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
    const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!res.ok) return { ok: false, code: (typeof data?.error === "string" ? data.error : "unexpected") as BookingErrorCode };
    return data ? { ok: true, data } : { ok: false, code: "unexpected" };
  } catch {
    return { ok: false, code: "network" };
  }
}

export const bookingClient = {
  quote: (getToken: GetToken, body: QuoteBody) => call<QuoteResponse>(getToken, "POST", "/api/quote", { body }),

  availability: (getToken: GetToken, stayId: string, from: string, to: string, signal?: AbortSignal) =>
    call<AvailabilityResponse>(getToken, "GET", `/api/availability?${new URLSearchParams({ stayId, from, to })}`, { signal }),

  checkout: (getToken: GetToken, body: CheckoutBody, idempotencyKey: string) =>
    call<CheckoutResponse>(getToken, "POST", "/api/checkout", { body, headers: { "Idempotency-Key": idempotencyKey } }),

  verify: (getToken: GetToken, body: VerifyBody) => call<VerifyResponse>(getToken, "POST", "/api/checkout/verify", { body }),

  bookings: (getToken: GetToken) => call<{ bookings: BookingSummary[] }>(getToken, "GET", "/api/bookings"),
};
