import { apiUrl } from "../stays/api-url";
import type {
  BlockConflict,
  BlockConflictResult,
  HostBlock,
  HostBooking,
  HostCallResult,
  HostCompanyCreated,
  HostStay,
  HostStayListItem,
  StayResponse,
} from "./types";

// The app's side of the host routes. Every call carries a fresh Clerk token (never a cached one), so a
// role change or a switch of company is seen at once. A failure is a short code: the server's, or
// "network". Nothing the server says is shown as text.

export type GetFreshToken = () => Promise<string | null>;

interface CallOptions {
  signal?: AbortSignal;
  body?: unknown;
  method?: "GET" | "POST" | "PATCH" | "DELETE";
}

async function call<T>(getToken: GetFreshToken, path: string, options: CallOptions = {}): Promise<HostCallResult<T>> {
  const url = apiUrl(path);
  if (!url) return { ok: false, code: "unavailable" };
  try {
    const token = await getToken();
    if (!token) return { ok: false, code: "unauthorized" };
    const method = options.method ?? (options.body !== undefined ? "POST" : "GET");
    const hasBody = options.body !== undefined;
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(hasBody ? { "Content-Type": "application/json" } : {}) },
      body: hasBody ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
    const data = (await res.json().catch(() => null)) as (T & { error?: string; organizationId?: string; conflicts?: BlockConflict[] }) | null;
    if (!res.ok) {
      const code = typeof data?.error === "string" ? data.error : "unexpected";
      const extra: { organizationId?: string; conflicts?: BlockConflict[] } = {};
      if (typeof data?.organizationId === "string") extra.organizationId = data.organizationId;
      if (Array.isArray(data?.conflicts)) extra.conflicts = data.conflicts;
      return { ok: false, code, ...extra };
    }
    // A 204 (block removed) carries no body.
    if (res.status === 204) return { ok: true, data: null as T };
    return data ? { ok: true, data } : { ok: false, code: "unexpected" };
  } catch {
    return { ok: false, code: "network" };
  }
}

export const hostClient = {
  stays: (getToken: GetFreshToken) => call<{ stays: HostStayListItem[] }>(getToken, "/api/host/stays"),

  bookings: (getToken: GetFreshToken) => call<{ bookings: HostBooking[] }>(getToken, "/api/host/bookings"),

  // One stay and its status. The screen polls this while a save publishes.
  getStay: (getToken: GetFreshToken, id: string, signal?: AbortSignal) =>
    call<StayResponse>(getToken, `/api/host/stays/${encodeURIComponent(id)}`, { signal }),

  // Creates a stay as a draft and publishes it when every check passes.
  createStay: (getToken: GetFreshToken, body: Record<string, unknown>) => call<StayResponse>(getToken, "/api/host/stays", { body }),

  // Edits an owned stay; a valid edit publishes again (a paused stay stays paused).
  updateStay: (getToken: GetFreshToken, id: string, body: Record<string, unknown>) =>
    call<StayResponse>(getToken, `/api/host/stays/${encodeURIComponent(id)}`, { method: "PATCH", body }),

  pauseStay: (getToken: GetFreshToken, id: string) =>
    call<StayResponse>(getToken, `/api/host/stays/${encodeURIComponent(id)}/pause`, { body: {} }),

  resumeStay: (getToken: GetFreshToken, id: string) =>
    call<StayResponse>(getToken, `/api/host/stays/${encodeURIComponent(id)}/resume`, { body: {} }),

  listBlocks: (getToken: GetFreshToken, id: string, signal?: AbortSignal) =>
    call<{ blocks: HostBlock[] }>(getToken, `/api/host/stays/${encodeURIComponent(id)}/blocks`, { signal }),

  // Blocks the nights; a 409 answers `dates_unavailable` with the ranges in the way.
  addBlock: (getToken: GetFreshToken, id: string, body: { checkIn: string; checkOut: string }) =>
    call<{ block: HostBlock } | BlockConflictResult>(getToken, `/api/host/stays/${encodeURIComponent(id)}/blocks`, { body }),

  removeBlock: (getToken: GetFreshToken, id: string, blockId: string) =>
    call<null>(getToken, `/api/host/stays/${encodeURIComponent(id)}/blocks?blockId=${encodeURIComponent(blockId)}`, { method: "DELETE" }),

  // Uploads one photo's raw bytes to the stay-image route and answers { assetId, url }. `contentType`
  // is the file's real type, so the server's byte sniff and the declared type agree.
  uploadStayImage: (
    getToken: GetFreshToken,
    input: { stayId: string | null; bytes: Uint8Array | ArrayBuffer; contentType: string },
  ) => uploadStayImage(getToken, input),

  // The server sends the invitation so its email button opens the app's accept screen.
  invite: (getToken: GetFreshToken, body: { emailAddress: string; role: string }) =>
    call<{ ok: true }>(getToken, "/api/host/invite", { body }),

  // Creates the company's Clerk organization and its Sanity host in one request. After a failure that
  // carries `organizationId`, send it back as `organizationId` so no second company is created.
  createCompany: (getToken: GetFreshToken, body: { companyName: string; hostName?: string; organizationId?: string }) =>
    call<HostCompanyCreated>(getToken, "/api/host/company", { body }),
};

/** The stays list as this module used to expose it, for the older callers. */
export type { HostStay };

// Uploads one photo's raw bytes to the stay-image route and answers { assetId, url }. `contentType`
// is the file's real type, so the server's byte sniff and the declared type agree.
export async function uploadStayImage(
  getToken: GetFreshToken,
  input: { stayId: string | null; bytes: Uint8Array | ArrayBuffer; contentType: string },
): Promise<HostCallResult<{ assetId: string; url: string | null }>> {
  const query = input.stayId ? `?stayId=${encodeURIComponent(input.stayId)}` : "";
  const url = apiUrl(`/api/host/stay-image${query}`);
  if (!url) return { ok: false, code: "unavailable" };
  try {
    const token = await getToken();
    if (!token) return { ok: false, code: "unauthorized" };
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": input.contentType },
      body: input.bytes as BodyInit,
    });
    const data = (await res.json().catch(() => null)) as { assetId?: string; url?: string | null; error?: string } | null;
    if (!res.ok || !data?.assetId) return { ok: false, code: typeof data?.error === "string" ? data.error : "unexpected" };
    return { ok: true, data: { assetId: data.assetId, url: data.url ?? null } };
  } catch {
    return { ok: false, code: "network" };
  }
}
