# Feature: Ask about this stay answered from the "LoomStay guest policies" Knowledge Base

Status: done

## Goal
A question typed in the Ask about this stay chat goes to a Clerk-guarded API route. A model (AI SDK + OpenRouter `openrouter/free`) only picks which Knowledge Base entries answer it. The route reads those entries from the Sanity Context endpoint and the chat shows their exact text as answer cards with the source. This is the replacement for Jev for this one decision.

## Context & Docs
- Today (plan 13): `src/features/ask-stay/` matches a typed question to 4 topics by keywords (`answers.ts`) and shows the stay's own text. Chips do the same. No backend.
- Context docs read while planning: `/docs/context/mcp-reference`, `/docs/context/mcp-tools`, `/docs/context/quickstart-knowledge-base`, `/docs/ai/context-migration-guide`.
  - Endpoint URL: `https://api.sanity.io/v2026-11-03/context/organizations/<orgId>/mcp/<name>`. Auth: an **organization** token with Context Viewer (`Authorization: Bearer`); project tokens get 403.
  - Knowledge Base tools: `initial_context` (outline of every KB: the `Knowledge base id: kb…` line plus entry paths with optional `[core]`/`[peripheral]` tags), `knowledge_base_read` (KB id + up to 20 outline paths, full entry content), `knowledge_base_search` (keyword).
  - Client: `@ai-sdk/mcp@^2` with `ai@^7` (`createMCPClient`, `mcpClient.tools()`), as in the quickstart. We have `ai` 7.0.188 and `@openrouter/ai-sdk-provider` 3.1.0.
- Existing server pieces reused: `server/api-guard.ts` (`requireSignedIn`, `enforceRateLimit`, `errorResponse`), the model-call style in `server/understand-search-server.ts` (`generateText` + `Output.object`, `openrouter/free`, `response-healing`, 90s stuck limit, 429 `model_limit`), client style in `understand-search-client.ts` (cancel, 100s stuck limit, never throws).
- Before building: re-read the installed `@ai-sdk/mcp` docs for the exact tool-call API (`mcpClient.tools()` then `execute`, or a direct call) and check the real result shape of `initial_context` and `knowledge_base_read` (step 1 is a spike for this).

## Decisions & Tradeoffs
These extend AGENTS.md ("Typed decisions: Jev", "Policy knowledge") and need approval:
1. **Model picks entries, code reads the text.** The model never runs the MCP tool loop and never writes answer text. It fills a schema `{ paths: enum(outline paths)[] (max 3) }` built from the live outline; code validates it and calls `knowledge_base_read` itself. What the guest sees is the entry text word for word. Same rule Jev had ("typed decision, no generated text").
2. **Scope (answered):** typed questions use the KB; topic chips keep showing the stay's own text instantly with no model call. If the route fails for any reason (signed out, 429, bad output, KB unreachable, cancel), the typed question falls back to today's keyword matching, so Ask never gets worse.
3. **No match is a result.** The model may return no paths; the chat then shows the existing "We couldn't find that" card with Contact support (which opens nothing yet).
4. **Outline cache.** The outline is read once per server instance and kept 10 minutes (best effort), so most questions cost one model call and one `knowledge_base_read`.
5. **Hosting.** Same as plans 14 and the search routes: Metro in development; `eas deploy --prod` for deployed builds and web. New server secrets go in the EAS `production` environment, never in the bundle, never behind `EXPO_PUBLIC_`.
6. **Privacy.** Only the question text is sent (no user id, email or stay id) to OpenRouter and Sanity. It is never sent to PostHog.
7. **Entry text format (answered after the spike).** Entries are Markdown with headings, tables and footnote markers. The chat renders the Markdown (`@ronradtke/react-native-markdown-display` 9.0.3, exact pin: maintained fork of the RN Markdown renderer, plain RN views so it runs on web too, styled from the design tokens, no `dangerouslySetInnerHTML`) and hides footnotes: code removes `[^id]` markers and the `[^id]: ...` definition lines before rendering, and changes nothing else in the entry text.
8. **Env names.** Server only: `SANITY_CONTEXT_KB_URL` (the "LoomStay guest policies" endpoint, `loomstay_policies`) and `SANITY_CONTEXT_VIEWER_TOKEN` (least privilege). `SANITY_CONTEXT_EDITOR_TOKEN` stays in `.env.local` and is not used by this feature. `SANITY_CONTEXT_MCP_URL` is a different, dataset endpoint (`groq_query`) and is not used here.

### Observed shapes (spike, 2026-12-04)
- `tools/list`: `initial_context`, `knowledge_base_read({paths: string[1..20], knowledgeBase?: string})`, `knowledge_base_search({query, return?: paths|entries, limit?})`. `knowledgeBase` is optional with one KB attached.
- `initial_context` returns one text block: `# loomstay_policies: Context`, the instructions, then `### LoomStay guest policies — <purpose>`, a line `Knowledge base id: \`kbO2Jk8X4394\``, lead-with/leave-out paragraphs, `2 entries.`, then one entry path per line (`cancellation_and_refunds`, `rules_during_your_stay`). No tags appeared on these two. `parseOutline` takes the lines after `N entries.` and keeps only well-formed paths.
- `knowledge_base_read` returns one text block per call: `# <Title>`, a summary paragraph, `##` sections with tables, `[^id]` footnote markers, then `[^id]: "quote" (source, line N)` definitions. The KB has only 2 entries today, so a cancellation question shows `cancellation_and_refunds` and a check-in/pets/house-rules question shows `rules_during_your_stay`.
- The auth works with the Viewer token over plain JSON-RPC POST (no `initialize` needed); the route uses `@ai-sdk/mcp` as approved.

Defaults picked (change if wrong): model `openrouter/free` with `response-healing`; max 3 entries per answer; 10 requests/minute per user; request body is `{question}` only, max 300 chars; source chip reads "Loom Stay policies" with the full "Source: LoomStay guest policies, <entry path>" in its accessibility label.

### Route contract
`POST /api/ask-policies` body `{ question: string }` -> `{ entries: [{ path, title, text }], knowledgeBase: string }` (empty `entries` means no match). Errors are short codes: 400 `bad_request`, 401 `unauthorized`, 429 `too_many_requests` / `model_limit`, 502 `model_failed` / `kb_failed` / `bad_model_output`, 503 `unavailable` (a secret missing).

## Step-by-Step Implementation
1. **Spike (no app code).** From a scratch script in the scratchpad dir, call the endpoint with the new token: `initial_context`, then `knowledge_base_read` on one path. Record the real shapes (outline text format, KB id line, entry title, entry body) and note them in this plan under "Observed shapes". Needs the three env values from "You need to".
2. **Dependency (approved).** `npx expo install @ai-sdk/mcp` pinned exactly, `@ai-sdk/mcp@^2` line compatible with `ai` 7. Add `SANITY_CONTEXT_KB_URL` and `SANITY_CONTEXT_VIEWER_TOKEN` (names only) to `.env.example`.
3. **Pure code, testable under `node --test`.** `src/features/ask-stay/policy-entries.ts` (no React/RN imports): `parseOutline(text)` -> `{ kbId, kbTitle, entries: [{ path, tag }] }`, `pathsSchema(entries)` (Zod enum built from the outline, max 3), `toPolicyCards(entries)` -> cards carrying `markdown` (footnote-stripped by `stripFootnotes`), the title, and source strings. Tests cover outline parsing (with and without tags), empty/none selection, a path not in the outline being rejected, `stripFootnotes` on the two real entries (markers and definitions gone, all other text identical), text preserved otherwise.
4. **Server.** `src/features/ask-stay/server/ask-policies-server.ts`: MCP client (`createMCPClient`, http transport, bearer), outline cache, `generateText` + `Output.object` with a system prompt listing the outline ("pick the entries whose text answers the question; return none if no entry does; never invent paths"), validation, `knowledge_base_read` for the chosen paths, `close()` in `finally`. Errors map to `ApiError` as in the contract; log only error names.
5. **Route.** `src/app/api/ask-policies+api.ts`: `requireSignedIn` first, `enforceRateLimit(userId, "ask-policies", 10)`, strict Zod body, call the server function, `errorResponse` on failure. Same shape as `understand-search+api.ts`.
6. **Client.** `src/features/ask-stay/ask-policies-client.ts`: `askPolicies(question, getToken, signal)` using `apiUrl()` and the Clerk token, 100s stuck limit, 10-minute pause after a `model_limit` 429, never throws (returns `{ outcome, entries? }`).
7. **Chat.** `ask-stay-screen.tsx`: a typed question appends the guest bubble and a pending assistant bubble ("Looking through our policies…" with a "Cut the search short" button that aborts and uses keyword matching); on result it becomes cards (or the not-found card); on failure it becomes today's `replyFor(...)` cards. Chips are unchanged. Late results from an older question are ignored by message id. `answers.ts` card type gains an optional `markdown` field; `answer-card.tsx` renders it with the Markdown component (a `policy-markdown.tsx` that maps headings, tables, lists and text to token classes/styles; colors from `useThemeColors`, no hex) inside the same tertiary card, with the same title and source chip.
8. **Analytics.** `ask_stay_policies_resolved` with `outcome` (`kb_answered`, `kb_no_match`, `fallback_error`, `fallback_limit`, `fallback_cancelled`), `entry_count`, latency bucket. Never the question text or entry text.
9. **Docs/close out.** Update AGENTS.md (Who owns what: policy knowledge and typed decisions, Ask section, Rules, env names, EAS secrets; keep under 150 lines), graphify incremental update, set this plan to `done` with a Result.

## Verification
- `npx tsc --noEmit` and `npx expo lint` clean; `node --import ./scripts/register-ts-resolver.mjs --test` for the new pure functions plus the existing suites.
- Route: 401 with no or malformed token; 400 for a missing/oversized question; 503 when the secrets are unset (`unavailable`).
- Realistic questions through the real route and the live KB (record chosen paths in the Result): a cancellation question, a pets question, a payment/deposit question, a question the KB does not cover (expects no match card), a two-topic question.
- Shown text equals the KB entry text word for word (compare against the Context app entry).
- Fallbacks each show keyword-matched cards and no error screen: route 429, model returns bad output, KB unreachable (wrong token), cancel button, airplane mode.
- Secrets: grep the web export for `SANITY_CONTEXT_VIEWER_TOKEN` name and value; question text absent from URLs and PostHog events.
- On web, Android and iOS (or the report says which was not checked): typed question shows pending bubble, then KB cards with source chip; chips unchanged and instant.

## You need to
1. Done: `SANITY_CONTEXT_VIEWER_TOKEN` and `SANITY_CONTEXT_KB_URL` are in `.env.local`.
2. Before a deployed build or the web app can use it: add both values to the EAS `production` environment, then redeploy with `eas deploy --prod`.

## Result
Built and checked on **web and the Android emulator**; **iOS not checked** (accepted by the user at close-out).

Built: `policy-entries.ts` (outline parse, path enum, footnote strip), `policy-blocks.ts` + `policy-markdown.tsx` (Markdown to token-styled blocks), `server/ask-policies-server.ts`, `src/app/api/ask-policies+api.ts`, `ask-policies-client.ts`, pending bubble and fallback in `ask-stay-screen.tsx`, `ask_stay_policies_resolved` event, AGENTS.md and `.env.example`. Dependency: `markdown-it` 15.0.3 (exact). `@ai-sdk/mcp` was added then removed (see below).

Changes from the plan: on EAS Hosting the route returned 502 `kb_connect_failed` in ~150 ms with `@ai-sdk/mcp` (it worked locally), so the route now calls the endpoint with plain `fetch` JSON-RPC (`tools/call`, `Authorization: Bearer`) and `@ai-sdk/mcp` is uninstalled. Errors name the step: `kb_outline_failed`, `kb_read_failed`, `kb_auth_failed` (401/403). Also: `eas deploy` publishes the last export in `dist/` and a CLI-triggered re-export ran out of memory once and published an empty site (404s), so always export first with `NODE_OPTIONS=--max-old-space-size=8192 npx expo export --platform web`. The first Markdown renderer picked (`@ronradtke/react-native-markdown-display`) pulls in a native icon package that would need a new development build, so it was removed for plain `markdown-it` with an own small renderer.

Verified: 15 new `node --test` cases (34 total across suites) pass; `tsc` and `expo lint` clean; live route logic against the real KB: cancellation question -> `cancellation_and_refunds`, dogs question -> `rules_during_your_stay`, Wi-Fi question -> no match (7s to 42s per call on the free router); route returns 401 with no or malformed token; on web (phone viewport, signed in as a throwaway `+clerk_test` user): typed cancellation question showed the pending bubble then the entry as a card with the tier table, source chip and no footnote markers, an uncovered question showed the not-found card, the Pets chip answered instantly from stay text, and "Cut the search short" fell back to keyword cards (two-topic question).

Android (dev build on the emulator, existing signed-in session, Metro on 8081): typed cancellation question showed the pending bubble then the entry card with header, source chip and the full tier table; a two-topic question showed two entry cards; "Cut the search short" fell back to the stay's own house-rules card. Bug found only on Android: two Knowledge Base cards share the topic `policy`, so `key={card.topic}` produced "Encountered two children with the same key"; the screen now keys cards by topic and position.

Production (https://loom-stay.expo.app, after setting `SANITY_CONTEXT_KB_URL` and `SANITY_CONTEXT_VIEWER_TOKEN` as EAS production secrets and deploying a fresh export): the route returned 200 with the cancellation entry (30s on the free router), and a typed dogs question in the live chat showed the pending bubble, then the Rules During Your Stay card with its House rules table. Earlier live attempts: stale export (old code), then an empty export (404s), then `kb_connect_failed` with `@ai-sdk/mcp`.

Not verified: iOS; production on Android and iOS; the no-match card and the chips on Android (same code as web); the 400 response (needs a valid Clerk token); web-export grep for the secret names (they appear only in `ask-policies-server.ts` under `src`); 429 `model_limit` pause; deployed build (secrets still to add to the EAS `production` environment, then `eas deploy --prod`). Metro on web ran out of memory once at the default 4 GB heap while server-rendering; it ran fine with `--max-old-space-size=8192`.
