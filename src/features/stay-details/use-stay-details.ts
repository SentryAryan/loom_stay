import { useCallback, useEffect, useState } from "react";

import { SANITY_QUERY_URL } from "@/features/stays/sanity-config";

import { STAY_DETAILS_QUERY, toStayDetails, type RawStayDetails, type StayDetails } from "./sanity-stay-details";

const REQUEST_TIMEOUT_MS = 10_000;

export type StayDetailsState =
  | { status: "loading"; stay: null }
  | { status: "error"; stay: null }
  | { status: "not-found"; stay: null }
  | { status: "ready"; stay: StayDetails };

async function fetchStay(id: string): Promise<StayDetails | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const url = `${SANITY_QUERY_URL}?query=${encodeURIComponent(STAY_DETAILS_QUERY)}&$id=${encodeURIComponent(JSON.stringify(id))}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`Sanity responded ${res.status}`);
    const body = (await res.json()) as { result?: RawStayDetails | null };
    return toStayDetails(body.result);
  } finally {
    clearTimeout(timer);
  }
}

// Per-id module cache so reopening a stay is instant. It is only read inside the effect, never
// during render (React Compiler memoizes render), so state always starts as "loading".
const cache = new Map<string, StayDetails>();

export function useStayDetails(id: string): StayDetailsState & { retry: () => void } {
  const [state, setState] = useState<StayDetailsState>({ status: "loading", stay: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const hit = cache.get(id);
    (hit ? Promise.resolve(hit) : fetchStay(id))
      .then((stay) => {
        if (stay) cache.set(id, stay);
        if (active) setState(stay ? { status: "ready", stay } : { status: "not-found", stay: null });
      })
      .catch(() => {
        if (active) setState({ status: "error", stay: null });
      });
    return () => {
      active = false;
    };
  }, [id, attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading", stay: null });
    setAttempt((n) => n + 1);
  }, []);
  return { ...state, retry };
}
