import { apiUrl } from "./api-url";
import type { ParsedQuery } from "./search-stays";
import { searchUnderstandingSchema, type SearchUnderstanding } from "./search-understanding-schema";
import { normalizeQuery, toParsedQuery } from "./understand-query";

// The model is never cut short for being slow (the free router takes from 2s to over 13s, and a
// call that can finish should finish). The guest can end the wait with the "Cut the search short"
// button. This only frees a call that is truly stuck, slightly after the server gives up on it (90s).
const STUCK_CALL_LIMIT_MS = 100_000;
const LIMIT_PAUSE_MS = 10 * 60 * 1000;
const MAX_CACHED_SENTENCES = 50;

export type UnderstandOutcome =
  | "model"
  | "fallback_error"
  | "fallback_stuck"
  | "fallback_limit"
  | "fallback_cancelled";

export interface Understood {
  parsed: ParsedQuery;
  outcome: UnderstandOutcome;
}

// After the free model quota is gone (the server says `model_limit`) stop asking until this time,
// so retries do not burn it.
let pausedUntil = 0;

const cache = new Map<string, SearchUnderstanding>();

function remember(key: string, value: SearchUnderstanding): void {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > MAX_CACHED_SENTENCES) cache.delete(cache.keys().next().value as string);
}

type GetToken = () => Promise<string | null>;

async function isModelLimit(res: Response): Promise<boolean> {
  if (res.status !== 429) return false;
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return body?.error === "model_limit";
}

/**
 * Asks the model what the sentence means. Never throws: on any failure, or when the guest cancels
 * through `cancelSignal`, the regex result comes back with the reason, so Search always has
 * filters to use.
 */
export async function understandSearch(
  text: string,
  regex: ParsedQuery,
  getToken: GetToken,
  cancelSignal?: AbortSignal,
): Promise<Understood> {
  const fallback = (outcome: UnderstandOutcome): Understood => ({ parsed: regex, outcome });
  const key = normalizeQuery(text);

  const cached = cache.get(key);
  if (cached) return { parsed: toParsedQuery(cached, text, regex), outcome: "model" };
  if (Date.now() < pausedUntil) return fallback("fallback_limit");

  const url = apiUrl("/api/understand-search");
  if (!url) return fallback("fallback_error");

  const controller = new AbortController();
  const onCancel = () => controller.abort();
  cancelSignal?.addEventListener("abort", onCancel);
  let isStuck = false;
  const timer = setTimeout(() => {
    isStuck = true;
    controller.abort();
  }, STUCK_CALL_LIMIT_MS);

  try {
    if (cancelSignal?.aborted) return fallback("fallback_cancelled");
    const token = await getToken();
    if (!token) return fallback("fallback_error");
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ sentence: text.trim() }),
      signal: controller.signal,
    });
    if (await isModelLimit(res)) {
      pausedUntil = Date.now() + LIMIT_PAUSE_MS;
      return fallback("fallback_limit");
    }
    if (!res.ok) return fallback("fallback_error");
    const checked = searchUnderstandingSchema.safeParse(await res.json());
    if (!checked.success) return fallback("fallback_error");
    remember(key, checked.data);
    return { parsed: toParsedQuery(checked.data, text, regex), outcome: "model" };
  } catch {
    if (cancelSignal?.aborted) return fallback("fallback_cancelled");
    return fallback(isStuck ? "fallback_stuck" : "fallback_error");
  } finally {
    clearTimeout(timer);
    cancelSignal?.removeEventListener("abort", onCancel);
  }
}
