import { apiUrl } from "../stays/api-url";
import type { HostBooking, HostCallResult, HostCompanyCreated, HostStay } from "./types";

// The app's side of the host routes. Every call carries a fresh Clerk token (never a cached one), so a
// role change or a switch of company is seen at once. A failure is a short code: the server's, or
// "network". Nothing the server says is shown as text.

export type GetFreshToken = () => Promise<string | null>;

async function call<T>(
  getToken: GetFreshToken,
  path: string,
  options: { signal?: AbortSignal; body?: unknown } = {},
): Promise<HostCallResult<T>> {
  const url = apiUrl(path);
  if (!url) return { ok: false, code: "unavailable" };
  try {
    const token = await getToken();
    if (!token) return { ok: false, code: "unauthorized" };
    const hasBody = options.body !== undefined;
    const res = await fetch(url, {
      method: hasBody ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token}`, ...(hasBody ? { "Content-Type": "application/json" } : {}) },
      body: hasBody ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
    const data = (await res.json().catch(() => null)) as (T & { error?: string; organizationId?: string }) | null;
    if (!res.ok) {
      const code = typeof data?.error === "string" ? data.error : "unexpected";
      return typeof data?.organizationId === "string" ? { ok: false, code, organizationId: data.organizationId } : { ok: false, code };
    }
    return data ? { ok: true, data } : { ok: false, code: "unexpected" };
  } catch {
    return { ok: false, code: "network" };
  }
}

export const hostClient = {
  stays: (getToken: GetFreshToken) => call<{ stays: HostStay[] }>(getToken, "/api/host/stays"),

  bookings: (getToken: GetFreshToken) => call<{ bookings: HostBooking[] }>(getToken, "/api/host/bookings"),

  // The server sends the invitation so its email button opens the app's accept screen.
  invite: (getToken: GetFreshToken, body: { emailAddress: string; role: string }) =>
    call<{ ok: true }>(getToken, "/api/host/invite", { body }),

  // Creates the company's Clerk organization and its Sanity host in one request. After a failure that
  // carries `organizationId`, send it back as `organizationId` so no second company is created.
  createCompany: (getToken: GetFreshToken, body: { companyName: string; hostName?: string; organizationId?: string }) =>
    call<HostCompanyCreated>(getToken, "/api/host/company", { body }),
};
