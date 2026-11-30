# Feature: Search Result Tracking

Status: done

## Goal
PostHog learns how every search ends, not just that it started: how many stays a settled search found, whether it was empty, and whether it failed. Empty searches become visible in analytics, and no typed text or personal data leaves the app.

## Context & Docs
- Parent: ARY-105.
- `src/features/stays/use-search-results.ts` owns the search request as `key = JSON.stringify(request)` and settles to `ready`, `empty` or `error`; `isRefreshing` means the previous list is still on screen while a new request runs.
- `src/app/(tabs)/search.tsx` renders the results; `src/app/filters.tsx` also uses the hook but only for its count.
- `countActiveFilters(parsed)` in `search-stays.ts` already counts price, amenities and category.
- `stay_search_submitted` fires before results (search.tsx, home.tsx) and stays unchanged. `stay_filters_applied` carries `result_count` already.
- React Compiler is on: no render-time reads of module state, no side effects in render. `posthog?.capture` is optional, so PostHog failures never block the app.

## Decisions & Tradeoffs
1. **The hook exposes a `requestKey`** (`"<request JSON>#<attempt>"`). It changes with the request and with each retry, so a retry after an error is a new attempt and reports again, while re-renders, sorts and favorite toggles never change it. The screen keeps the last reported key in a ref, so one event per attempt even with React StrictMode's double effect.
2. **The whole `search.tsx`, not `filters.tsx`,** reports the event. The filter sheet reuses the hook for its count; reporting there as well would double every filtered search. Changing filters while the sheet is open already fires the event for the request behind it, and closing the sheet reports the same `requestKey` once (the ref on search.tsx is separate, so the search screen reports the settled request too; the sheet never does).
3. **A small pure helper `search-events.ts`** turns `(status, isRefreshing, filters, resultCount)` into the event name and properties or `null`. It keeps the effect in `search.tsx` short and puts the "never send text" property shape in one place.
4. **`stay_search_failed` carries only `reason: "error"`**, no message: error text can echo the request.
5. **The Search tab's first load is not a search.** It opens with no words and no filters and lists every stay, so `searchOutcome` reports nothing when `filters.words` is empty and no filter is active.
6. **No test runner for TS in this repo** (no test script, no jest/vitest config). The helper was checked by compiling it with `tsc` and running `node` assertions plus the live Sanity query; no test file is committed.

## Step-by-Step Implementation
1. `use-search-results.ts`: add `requestKey` to `SearchResultsState`, compute `"${key}#${attempt}"`, return it in all three branches.
2. New `src/features/stays/search-events.ts`: `searchResultedProperties(filters, resultCount)` (`result_count`, `is_empty`, `active_filter_count`) and `searchOutcome(status, isRefreshing, filters, resultCount)` returning the event or `null`.
3. `search.tsx`: read `requestKey`, add a `useEffect` guarded by a `reportedKey` ref that captures `stay_search_resulted` / `stay_search_failed` once per attempt.
4. Update the AGENTS.md Analytics bullet; add this plan.

## Verification
- `npx expo lint` and `npx tsc --noEmit` pass (one pre-existing `global.css` side-effect import error that also fails without this change).
- Live Sanity query for "castle with a helipad under $20 a night": 0 results, event `stay_search_resulted` with `is_empty: true`, `result_count: 0`, `active_filter_count: 1`.
- Live Sanity query for "quiet pet friendly cabin with a hot tub under $300": 2 results, event `stay_search_resulted` with `is_empty: false`, `result_count: 2`, `active_filter_count: 4`.
- `searchOutcome` returns `null` while `isRefreshing`, for `loading`, and for the empty default load.
- No typed word appears in the serialized properties.

## Result
Searches now report their outcome to PostHog. Files: new `src/features/stays/search-events.ts` (`searchResultedProperties`, `searchOutcome`); changed `src/features/stays/use-search-results.ts` (returns `requestKey`), `src/app/(tabs)/search.tsx` (once-per-attempt effect capturing `stay_search_resulted` / `stay_search_failed`), `AGENTS.md` (Analytics bullet).

Verified: `npx expo lint --no-cache` clean; `npx tsc --noEmit` shows only the pre-existing `global.css` side-effect import error (it also fails on `master` without this change). Compiled `search-events.ts` + `search-stays.ts` with `tsc` and ran them under `node` against the live Sanity host: "castle with a helipad under $20 a night" → 0 results → `stay_search_resulted` `{result_count: 0, is_empty: true, active_filter_count: 1}`; "quiet pet friendly cabin with a hot tub under $300" → 2 results → `{result_count: 2, is_empty: false, active_filter_count: 4}`; `isRefreshing`, `loading` and the empty default load return `null`; no typed word in the serialized properties.

Not verified on a device: this machine has no Android emulator or `adb` and no PostHog token in the environment, so the in-app PostHog capture was not observed live. The event logic was verified by running the same helper the screen calls against live Sanity data. No test file was added because the repo has no TS test runner.
