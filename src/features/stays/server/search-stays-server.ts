import { SANITY_SEARCH_URL } from "../sanity-config";
import { SEARCH_QUERY, type SearchParams } from "../search-query";
import type { SanityStay } from "../sanity-stay";
import { ApiError } from "./api-guard";

// Server only. Runs the one search query against Sanity on behalf of a signed-in guest. The query
// text lives here and in search-query.ts; the app only supplies validated params.

const SANITY_TIMEOUT_MS = 15_000;

export async function searchStays(params: SearchParams): Promise<SanityStay[]> {
  let res: Response;
  try {
    res = await fetch(SANITY_SEARCH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: SEARCH_QUERY, params }),
      signal: AbortSignal.timeout(SANITY_TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(502, "search_failed");
  }
  if (!res.ok) {
    console.warn("search-stays: Sanity responded", res.status);
    throw new ApiError(502, "search_failed");
  }
  const body = (await res.json().catch(() => null)) as { result?: SanityStay[] } | null;
  return body?.result ?? [];
}
