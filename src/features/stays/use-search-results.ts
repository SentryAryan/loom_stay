import { useAuth } from "@clerk/expo";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { apiUrl } from "./api-url";
import { toStays, type SanityStay } from "./sanity-stay";
import { buildSearchRequest, type SearchRequest } from "./search-query";
import type { ParsedQuery } from "./search-stays";
import type { Stay } from "./stays";

// Covers the route's own 15s Sanity limit plus the hop. This is the stay search, not the model call.
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_CACHED_SEARCHES = 20;

export interface SearchResultsState {
  status: "loading" | "error" | "empty" | "ready";
  stays: readonly Stay[];
  /** True while a new search runs and the previous results are still on screen. */
  isRefreshing: boolean;
  retry: () => void;
  /**
   * Identifies one attempt at one request. It changes with the request and with each retry, so
   * callers can report a settled search once per attempt. Never send it to analytics: the request
   * carries the guest's words.
   */
  requestKey: string;
}

// The search goes through our own API route: it checks the Clerk session, validates the params and
// runs the GROQ query, which only the server knows. The app sends the params, never a query.
async function fetchSearch(
  request: SearchRequest,
  signal: AbortSignal,
  getToken: () => Promise<string | null>,
): Promise<readonly Stay[]> {
  const url = apiUrl("/api/search-stays");
  if (!url) throw new Error("No API origin configured");
  const token = await getToken();
  if (!token) throw new Error("Not signed in");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ params: request.params }),
    signal,
  });
  if (!res.ok) throw new Error(`Search responded ${res.status}`);
  const body = (await res.json()) as { result?: SanityStay[] };
  return toStays(body.result ?? []);
}

// Recent searches, so coming back to one is instant. Oldest entry goes first. Cleared by retry.
const cache = new Map<string, readonly Stay[]>();

function remember(key: string, stays: readonly Stay[]): void {
  cache.delete(key);
  cache.set(key, stays);
  if (cache.size > MAX_CACHED_SEARCHES) cache.delete(cache.keys().next().value as string);
}

// What the last finished request left behind. Only set from async callbacks.
interface Settled {
  key: string;
  status: "none" | "ready" | "empty" | "error";
  stays: readonly Stay[];
}

const NOTHING_YET: Settled = { key: "", status: "none", stays: [] };

export function useSearchResults(parsed: ParsedQuery): SearchResultsState {
  const { getToken } = useAuth();
  // The effect reads the latest getToken without re-running when Clerk hands out a new function.
  const getTokenRef = useRef(getToken);
  useEffect(() => {
    getTokenRef.current = getToken;
  }, [getToken]);
  const request = useMemo(() => buildSearchRequest(parsed), [parsed]);
  const key = JSON.stringify(request.params);
  const [settled, setSettled] = useState<Settled>(NOTHING_YET);
  const [attempt, setAttempt] = useState(0);
  const requestKey = `${key}#${attempt}`;

  // The cache is only read here, never during render: React Compiler would memoize a render-time
  // read of module state and never see the result arrive.
  useEffect(() => {
    let isActive = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const cachedStays = cache.get(key);
    (cachedStays
      ? Promise.resolve(cachedStays)
      : fetchSearch(request, controller.signal, () => getTokenRef.current()))
      .then((stays) => {
        remember(key, stays);
        if (isActive) setSettled({ key, status: stays.length ? "ready" : "empty", stays });
      })
      .catch(() => {
        if (isActive) setSettled({ key, status: "error", stays: [] });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [key, request, attempt]);

  const retry = useCallback(() => {
    cache.clear();
    setSettled(NOTHING_YET);
    setAttempt((n) => n + 1);
  }, []);

  if (settled.status !== "none" && settled.key === key) {
    return { status: settled.status, stays: settled.stays, isRefreshing: false, retry, requestKey };
  }
  // A new search is running: keep the last results visible instead of flashing an empty list.
  if (settled.status === "ready" || settled.status === "empty") {
    return { status: settled.status, stays: settled.stays, isRefreshing: true, retry, requestKey };
  }
  return { status: "loading", stays: [], isRefreshing: false, retry, requestKey };
}
