# Feature: LLM-assisted search understanding (negation, number words, synonyms)

Status: done

## Goal
Search reads a sentence more accurately than the regex parser does. A model (OpenRouter free router, called through the Vercel AI SDK from an API route) turns the sentence into a typed, enum-constrained filter object that code validates and turns into GROQ params. It runs only when the regex parser is likely to get the sentence wrong (negation, number words, odd phrasing), and every failure falls back to today's regex result, so Search never gets worse.

## Context & Docs
- Today: `parseQuery` in `src/features/stays/search-stays.ts` reads price, amenities, category by regex; leftover words rank through `text::semanticSimilarity()` (`search-query.ts`, plan 10). Gaps found by reading it: negation ("no pets", "away from the city" become positive filters), number words ("under three hundred", "300 dollars"), synonym and context misses ("cabin fever", "swimming pool" by keyword), place not parsed.
- State: `SearchStateProvider` (`search-state.tsx`) calls `parseQuery` in `startSearch` (Home pill) and `commitText` (Search submit). `useSearchResults(parsed)` then POSTs `buildSearchRequest(parsed)` to Sanity. Chips and the filter sheet edit the same `ParsedQuery`.
- No `src/app/api/` yet; `app.json` has `web.output: "server"`, so Expo Router API routes (`src/app/api/*+api.ts`) are available. `ai`, `zod` and any OpenRouter provider are not installed.
- OpenRouter docs (checked while planning): `openrouter/free` picks a free model at random from those that support the request's needs (structured outputs, tool calling); free models are limited to 50 requests/day, or 1000/day once at least $10 of credits has been bought; `@openrouter/ai-sdk-provider` exposes `createOpenRouter({ apiKey })` and works with `generateObject`; a `response-healing` plugin repairs malformed JSON on non-streaming requests.
- Before building: read the installed `ai` major's docs (AGENTS.md rule). If it is v6/v7, `generateObject` may be replaced by `generateText` with `Output.object`; use whichever the installed version documents. Read the Clerk Expo docs/skill for verifying a session inside an API route. Check `https://docs.expo.dev/versions/v58.0.0/` for API route hosting.

## Decisions & Tradeoffs
These reverse or extend decisions in AGENTS.md and plan 10, so they need explicit approval:
1. **A model reads search sentences.** AGENTS.md says "Typed decisions: Jev" and "No LLM runs in the app" (that line is about answer text, which stays true: no generated text is shown). This plan uses OpenRouter + AI SDK instead of Jev for this one job because that is what the user chose and what the free plan allows. Jev stays the plan for other typed decisions.
2. **The model only fills a schema.** It never writes GROQ or a price from nothing, and never produces text shown to the guest. Code validates every field (enums, numeric range, length) and builds the query; values reach Sanity only as params. Same rule Jev has.
3. **Regex first, model only when needed (the "gate").** `needsModel(text, parsed)` is true when the sentence has a negation word (no, not, without, non, avoid, except, away from, don't, never), a number word or currency word the regex did not turn into a price (three hundred, bucks, dollars, usd), or a digit run that was not parsed. Everything else (most searches) keeps today's instant, free, deterministic path. This is what makes the 50 requests/day free limit survivable in development.
4. **On any failure, use the regex result.** Timeout (4s), network error, HTTP 429/5xx, invalid JSON, schema failure: all return the regex `ParsedQuery`. A 429 also stops further model calls for 10 minutes (module-level flag) so we do not burn the quota on retries.
5. **When the model succeeds its output replaces the regex output** (it saw the whole sentence). Chip and filter-sheet edits afterwards edit that result and never call the model again.
6. **Wait for the model on gated sentences instead of showing wrong results first.** The Search screen shows "Understanding your search…" for up to 4s. Showing regex results first would flash a pets-only list for "no pets".
7. **Excluded filters are part of `ParsedQuery`.** New fields `excludedAmenities` and `excludedCategories` (`"pets"` in `excludedAmenities` means `petsAllowed != true`). They show as chips with a "No " prefix (`No Pets`, `No City`); tapping removes them. The filter sheet leaves them alone and "Reset" clears them. `countActiveFilters` counts them.
8. **Scope:** price (any phrasing), amenities, categories, and their exclusions, plus cleaner ranking text. Guests, dates and a hard place filter are out of scope (the Sanity data/queries do not filter on them today); a place name stays ranking text. Say so if you want them next.
9. **Route and auth.** `src/app/api/understand-search+api.ts` verifies the Clerk session first (AGENTS rule), then calls the model. The app sends `Authorization: Bearer <clerk token>`. The OpenRouter key exists only as `OPENROUTER_API_KEY` in server env; never `EXPO_PUBLIC_`.
10. **Hosting.** API routes run in Metro during development but native builds need a deployed origin. The route's origin is public, so `EXPO_PUBLIC_API_ORIGIN` is fine (web uses same-origin). Where it is deployed (EAS Hosting is the likely choice) is the user's call; until then native testing uses the Metro dev origin.
11. **Privacy.** Only the sentence is sent, with no user id, email or name. It does cross to OpenRouter and the routed free provider, and free endpoints may log or publish prompts depending on account settings, so the user checks the OpenRouter privacy setting (see "You need to"). Typed text still never goes to PostHog.
12. **Caching.** Client: understanding results cached in memory by normalized sentence (lowercase, trimmed, collapsed spaces). Server: small in-memory LRU, same key. Both are best-effort.

Defaults picked (change if wrong): model id `openrouter/free` with the `response-healing` plugin; 4s timeout; schema below; "No X" chip wording.

### Schema (Zod, enum-constrained)
```ts
z.object({
  maxPrice: z.number().int().min(10).max(5000).nullable(),
  amenities: z.array(z.enum(AMENITY_IDS)).max(8),          // wanted
  excludedAmenities: z.array(z.enum(AMENITY_IDS)).max(8),  // "no pets" -> ["pets"]
  categories: z.array(z.enum(CATEGORY_IDS)).max(4),
  excludedCategories: z.array(z.enum(CATEGORY_IDS)).max(4),
  rankingText: z.string().max(120),                        // soft words only: quiet, cozy, romantic, a place name
})
```
Post-validation in code: drop an id from the wanted list if it is also excluded (exclusion wins), dedupe, and if the model returns a maxPrice that is far from any number in the sentence for a numeric phrasing, prefer the regex price (guards against hallucinated prices).

## Step-by-Step Implementation
1. **Types and GROQ (no model yet).** Extend `ParsedQuery` with `excludedAmenities` and `excludedCategories` (empty by default in `parseQuery`); add `withExcludedAmenity/Category` helpers and count them in `countActiveFilters`. In `search-query.ts` add the filters `count($excludedAmenities[@ in ^.amenities]) == 0`, `!(category in $excludedCategories)` and `($noPets == false || petsAllowed != true)` (pets excluded is mapped out of `excludedAmenities` like wanted pets is today) and the matching params. Test each filter against Sanity through the MCP before moving on.
2. **Chips.** `filter-chips.tsx` shows excluded entries as "No <label>" chips that remove on tap; `filters.tsx` Reset also clears them.
3. **Gate + merge, pure code.** New `src/features/stays/understand-query.ts` (no React or RN imports, so it can run under `node --test`): `needsModel`, `toParsedQuery(modelOutput, regexParsed)` (validation rules above), `normalizeQuery`.
4. **Dependencies (ask first, then add).** `npx expo install ai zod @openrouter/ai-sdk-provider` with `ai` and the provider pinned to exact versions. Add `OPENROUTER_API_KEY` (name only) to `.env.example`; the user puts the value in `.env.local`.
5. **API route.** `src/app/api/understand-search+api.ts`: verify the Clerk session, validate the body (sentence string, max 300 chars), check the server LRU, call the model with a system prompt that lists the allowed ids and the rules ("exclusion words go in excluded*", "return numbers only", "rankingText = soft words only, no filter words"), return the validated object. Return typed error statuses (401, 400, 429, 502); never return model text or stack traces.
6. **Client call.** `understand-query.ts` (client half) gets `understandSearch(text, getToken)` with a 4s `AbortController`, the 10-minute 429 cool-down, the client cache, and the fallback to the regex result. It never throws.
7. **State.** `search-state.tsx`: `startSearch` and `commitText` run `parseQuery`, then if `needsModel` call `understandSearch`, with an `isUnderstanding` flag in the context and a request counter ref so a late result from an older sentence is ignored. Non-gated sentences stay fully synchronous, exactly as today.
8. **Search screen.** `search.tsx` shows the "Understanding your search…" state (accessible live region) while `isUnderstanding`; results fetch starts after it settles. Home's pill needs no change beyond the shared state.
9. **Analytics.** `stay_search_understood` with `outcome` (`skipped`, `model`, `fallback_error`, `fallback_timeout`, `fallback_limit`) and a latency bucket. No text, no model output.
10. **Docs.** Update AGENTS.md: "Typed decisions" (search uses OpenRouter + AI SDK, Jev still the choice elsewhere), "Rules" (secret key, route auth), the Search section (gate, fallback, excluded filters), commands/env notes; keep under 150 lines. Set this plan to `done` with a Result.

## Verification
- `npx tsc --noEmit` and `npx expo lint` clean.
- `node --test` for the pure functions: gate true/false cases (every sentence in the table below), `toParsedQuery` rules (exclusion wins, price guard, dedupe), normalization.
- Sentence table, run through the route and checked against Sanity (expected filters in brackets):
  1. "cabin, no pets, under three hundred" (cabin, excluded pets, max 300)
  2. "quiet place away from the city" (excluded city, rank: quiet)
  3. "romantic villa with pool, around 250 dollars" (villa, pool, max 250, rank: romantic)
  4. "dog friendly cabin with hot tub under $300" (not gated; same as today)
  5. "cabin fever getaway" (no cabin category from "cabin fever")
  6. "beach house without a pool" (beach, excluded pool)
- Fallbacks, each shows today's regex results and no error screen: airplane mode, route returns 429 (and no further calls for 10 minutes), model returns invalid JSON, 4s timeout, `OPENROUTER_API_KEY` missing.
- Route returns 401 without a valid Clerk token.
- Typed text is absent from URLs and from every PostHog event; the bundle contains no OpenRouter key (grep the Metro export for the key name and value).
- Free-limit behavior: count of real model calls for a normal session stays small (non-gated searches make none).
- On web, Android and iOS (or the report says which was not checked): gated search shows the understanding state, then correct results and "No …" chips; non-gated search is unchanged and instant; removing a "No …" chip refetches without calling the model.

## Result
Built and checked in pieces; **not yet checked inside the running app** (the emulator is signed out and only the user can complete Google sign-in), so Status stays `approved`.

Built: exclusion fields and GROQ filters (`search-stays.ts`, `search-query.ts`, chips, filter Reset); gate and merge (`understand-query.ts`); schema (`search-understanding-schema.ts`); route (`src/app/api/understand-search+api.ts`, `server/understand-search-server.ts`); client (`understand-search-client.ts`); state and screen (`search-state.tsx`, `search.tsx`); `stay_search_understood` event; AGENTS.md and `.env.example`. Added dependencies: `ai` 7.0.188, `@openrouter/ai-sdk-provider` 3.1.0, `zod`, and `@clerk/backend` 3.35.1 (approved separately, needed for session verification).

Fix after first in-app test: "cabin, no pets, under three hundred" showed Pet Friendly and no price chip, because the model call timed out (free router latency) and the fallback was the old regex, which reads "no pets" as "pets". The regex now reads plain negation and number-word/"k"/"dollars" prices itself (`price-words.ts`, `findPhrases` in `search-stays.ts`), and `needsModel` only fires for what is still unread, so common sentences are instant and never touch the model. Rechecked on the Android emulator: the same sentence shows No Pets, Cabins and Under $300 at once, with one result (Riverside Cottage, $58) matching the same filter run in Sanity. 17 `node --test` cases pass.

Follow-up round (user requests):
- **Model time limits removed.** The 8s client and 7.5s server limits cut off calls that would have finished (a call took about 10s on Android and finished fine afterwards). Now only a stuck call is freed: 90s server, 100s client. While the model reads, Search shows "Finding the best matches for you…" with a "Cut the search short" button that aborts the request and applies the regex result (outcome `fallback_cancelled`). Verified on Android and on web at a phone viewport: loader, cancel, and a run left to finish.
- **Sanity search moved behind a verified route.** `src/app/api/search-stays+api.ts` checks the Clerk session, rate-limits per user (60/min; the model route 10/min), validates the params with a strict Zod schema and runs the GROQ text server-side, so a client can no longer send its own query. Shared guard in `server/api-guard.ts`. `scripts/search-request-schema.test.mjs` checks that everything the app can send passes the schema and that tampered bodies are rejected. Home still reads the public dataset directly from the CDN.
- **Bug caught on the way:** `@clerk/backend`'s `verifyToken` returns the claims directly, not `{data}`; reading `result.data.sub` crashed every valid request (502 "unexpected"). Fixed; checked live on Android and web with a real token.

Changes from the plan, found by trying it:
- Timeouts are 8s client / 7.5s server, not 4s: three real calls to `openrouter/free` took 2.7s, 4.1s and 13.6s (a different free model answers each time).
- The model once returned every other category as "wanted" for "away from the city"; the prompt now forbids inferring wanted values and `toParsedQuery` drops a wanted list that is just the complement of the exclusion (tested).
- Idioms like "cabin fever" are not gated, so they still read as the cabin category. The plan's sentence 5 is not met.

Verified: 15 `node --test` cases pass; the new GROQ filters return consistent counts against production (30 stays; 17 without pets, 22 without city, 21 without pool); 5 sentences through the real router gave correct filters when they answered (3 of 3 in the second run; in the first run 4 of 5 timed out at 3.5s); the route returns 401 with no token and with a malformed token; `tsc` and `expo lint` clean for `src` and `scripts`.

Not verified: the in-app flow (understanding state, "No X" chips, fallback screens) on web, Android and iOS; the route with a real Clerk token; native outside development (needs `EXPO_PUBLIC_API_ORIGIN`).
