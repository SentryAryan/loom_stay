import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { APICallError, generateText, Output } from "ai";

import { normalizeQuery } from "../understand-query";
import {
  AMENITY_IDS,
  CATEGORY_IDS,
  searchUnderstandingSchema,
  type SearchUnderstanding,
} from "../search-understanding-schema";
import { ApiError } from "./api-guard";

// Server only: imported by src/app/api/understand-search+api.ts and nothing in the app bundle.
// The free router picks a different free model per call, so this asks for a schema, validates the
// answer, and lets the app fall back to its regex parser on any failure.

const MODEL_ID = "openrouter/free";

// A call is never cut short for being slow: measured latency on the free router runs from under 2s
// to over 13s, and a call that can finish should finish. This only frees a call that is truly
// stuck. The app waits slightly longer (understand-search-client.ts).
const STUCK_CALL_LIMIT_MS = 90_000;

const MAX_CACHED_SENTENCES = 200;

const SYSTEM_PROMPT = `You turn a guest's stay search sentence into filters for a rental app.
Answer only with the JSON object asked for. Rules:
- amenities: things the guest wants. Allowed values: ${AMENITY_IDS.join(", ")}. "pets" means pet or dog friendly.
- excludedAmenities: things the guest does NOT want ("no pets", "without a pool"). Same allowed values.
- categories: kinds of stay the guest wants. Allowed values: ${CATEGORY_IDS.join(", ")}.
- excludedCategories: kinds of stay the guest does NOT want ("not in the city", "away from the city" -> city). Same allowed values.
- maxPrice: nightly budget in whole US dollars, or null. Read number words ("three hundred" -> 300) and "around/under/about N". Never guess a price that is not in the sentence.
- rankingText: only the soft words that describe the feel or place (quiet, cozy, romantic, a place name). Leave out price, amenity and category words. Empty string if none.
- Only put something in a wanted list (amenities, categories) if the guest names it or a plain synonym of it. Never infer a wanted value from a mood ("quiet", "cozy") or from an exclusion: "away from the city" means excludedCategories ["city"] and categories [].
- Never put a value in both a wanted and an excluded list. Use only the allowed values.`;

// Best effort and per server instance: a repeated sentence costs no model call.
const cache = new Map<string, SearchUnderstanding>();

function remember(key: string, value: SearchUnderstanding): void {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > MAX_CACHED_SENTENCES) cache.delete(cache.keys().next().value as string);
}

export async function understandSentence(sentence: string): Promise<SearchUnderstanding> {
  const key = normalizeQuery(sentence);
  const cached = cache.get(key);
  if (cached) return cached;

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new ApiError(503, "unavailable");

  const openrouter = createOpenRouter({ apiKey, appName: "Loom Stay" });
  try {
    const { output } = await generateText({
      model: openrouter.chat(MODEL_ID, { plugins: [{ id: "response-healing" }] }),
      output: Output.object({ schema: searchUnderstandingSchema }),
      system: SYSTEM_PROMPT,
      prompt: sentence,
      temperature: 0,
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(STUCK_CALL_LIMIT_MS),
    });
    const checked = searchUnderstandingSchema.safeParse(output);
    if (!checked.success) throw new ApiError(502, "bad_model_output");
    remember(key, checked.data);
    return checked.data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // The free quota is used up: the app stops asking for a while (see understand-search-client.ts).
    if (APICallError.isInstance(error) && error.statusCode === 429) throw new ApiError(429, "model_limit");
    // Details stay in the server log, never in the response: no model text, no stack.
    console.warn("understand-search: model call failed", error instanceof Error ? error.name : "unknown");
    throw new ApiError(502, "model_failed");
  }
}
