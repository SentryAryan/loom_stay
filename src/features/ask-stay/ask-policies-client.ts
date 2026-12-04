import { z } from "zod";

import { apiUrl } from "@/features/stays/api-url";

import { toPolicyCard, type PolicyEntry } from "./policy-entries";
import type { AnswerCard } from "./answers";

// Same waiting rules as understand-search-client.ts: a slow model is never cut short; the guest can
// end the wait with a button, and only a truly stuck call is freed (slightly after the server's 90s).
const STUCK_CALL_LIMIT_MS = 100_000;
const LIMIT_PAUSE_MS = 10 * 60 * 1000;

export type PolicyOutcome =
  | "kb_answered"
  | "kb_no_match"
  | "fallback_error"
  | "fallback_stuck"
  | "fallback_limit"
  | "fallback_cancelled";

export type PolicyResult =
  | { outcome: "kb_answered"; cards: AnswerCard[] }
  | { outcome: Exclude<PolicyOutcome, "kb_answered"> };

const responseSchema = z.object({
  knowledgeBase: z.string(),
  entries: z.array(z.object({ path: z.string(), title: z.string(), markdown: z.string() })),
});

type GetToken = () => Promise<string | null>;

// After the free model quota is gone (the server says `model_limit`) stop asking until this time.
let pausedUntil = 0;

async function isModelLimit(res: Response): Promise<boolean> {
  if (res.status !== 429) return false;
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return body?.error === "model_limit";
}

/**
 * Asks the policies route which Knowledge Base entries answer the question. Never throws: on any
 * failure, or when the guest cancels through `cancelSignal`, the outcome says why and the chat
 * falls back to keyword matching. `kb_no_match` means the route worked and nothing answers.
 */
export async function askPolicies(
  question: string,
  getToken: GetToken,
  cancelSignal?: AbortSignal,
): Promise<PolicyResult> {
  if (Date.now() < pausedUntil) return { outcome: "fallback_limit" };
  const url = apiUrl("/api/ask-policies");
  if (!url) return { outcome: "fallback_error" };

  const controller = new AbortController();
  const onCancel = () => controller.abort();
  cancelSignal?.addEventListener("abort", onCancel);
  let isStuck = false;
  const timer = setTimeout(() => {
    isStuck = true;
    controller.abort();
  }, STUCK_CALL_LIMIT_MS);

  try {
    if (cancelSignal?.aborted) return { outcome: "fallback_cancelled" };
    const token = await getToken();
    if (!token) return { outcome: "fallback_error" };
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ question: question.trim() }),
      signal: controller.signal,
    });
    if (await isModelLimit(res)) {
      pausedUntil = Date.now() + LIMIT_PAUSE_MS;
      return { outcome: "fallback_limit" };
    }
    if (!res.ok) return { outcome: "fallback_error" };
    const checked = responseSchema.safeParse(await res.json());
    if (!checked.success) return { outcome: "fallback_error" };
    if (checked.data.entries.length === 0) return { outcome: "kb_no_match" };
    const entries: PolicyEntry[] = checked.data.entries;
    return {
      outcome: "kb_answered",
      cards: entries.map((entry) => toPolicyCard(entry, checked.data.knowledgeBase)),
    };
  } catch {
    if (cancelSignal?.aborted) return { outcome: "fallback_cancelled" };
    return { outcome: isStuck ? "fallback_stuck" : "fallback_error" };
  } finally {
    clearTimeout(timer);
    cancelSignal?.removeEventListener("abort", onCancel);
  }
}
