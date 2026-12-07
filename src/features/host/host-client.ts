import { apiUrl } from "../stays/api-url";
import type { HostBooking, HostCallResult, HostStay } from "./types";

// The app's side of the host routes. Every call carries a fresh Clerk token (never a cached one), so a
// role change or a switch of company is seen at once. A failure is a short code: the server's, or
// "network". Nothing the server says is shown as text.

export type GetFreshToken = () => Promise<string | null>;

async function call<T>(getToken: GetFreshToken, path: string, signal?: AbortSignal): Promise<HostCallResult<T>> {
  const url = apiUrl(path);
  if (!url) return { ok: false, code: "unavailable" };
  try {
    const token = await getToken();
    if (!token) return { ok: false, code: "unauthorized" };
    const res = await fetch(url, { method: "GET", headers: { Authorization: `Bearer ${token}` }, signal });
    const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!res.ok) return { ok: false, code: typeof data?.error === "string" ? data.error : "unexpected" };
    return data ? { ok: true, data } : { ok: false, code: "unexpected" };
  } catch {
    return { ok: false, code: "network" };
  }
}

export const hostClient = {
  stays: (getToken: GetFreshToken) => call<{ stays: HostStay[] }>(getToken, "/api/host/stays"),

  bookings: (getToken: GetFreshToken) => call<{ bookings: HostBooking[] }>(getToken, "/api/host/bookings"),
};
