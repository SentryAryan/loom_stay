import { apiUrl } from "./api-url";

type GetToken = () => Promise<string | null>;

/** Reads the signed-in guest's saved stay ids from our server. Returns null on any failure. */
export async function fetchSavedIds(getToken: GetToken): Promise<string[] | null> {
  return callSavedStays(getToken, "GET");
}

/** Saves or unsaves one stay on the server. Returns the server's list, or null on any failure. */
export async function sendSaved(getToken: GetToken, id: string, saved: boolean): Promise<string[] | null> {
  return callSavedStays(getToken, "PATCH", { id, saved });
}

async function callSavedStays(getToken: GetToken, method: "GET" | "PATCH", body?: object): Promise<string[] | null> {
  const url = apiUrl("/api/saved-stays");
  if (!url) return null;
  try {
    const token = await getToken();
    if (!token) return null;
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { ids?: unknown } | null;
    return Array.isArray(data?.ids) ? data.ids.filter((id): id is string => typeof id === "string") : null;
  } catch {
    return null;
  }
}
