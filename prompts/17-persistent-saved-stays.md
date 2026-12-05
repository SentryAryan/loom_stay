# Feature: Persistent Saved stays

Status: done

## Goal
Hearts survive restarts and follow the guest across devices (web, Android, iOS). Saved stay IDs are private to the guest and never enter the public Sanity dataset; stay content stays in Sanity.

## Context & Docs
- Clerk Backend SDK `users.getUser` / `users.updateUserMetadata` (`@clerk/backend` 3.35.1, already installed); `privateMetadata` is invisible to the client. Re-read the current docs page before coding.
- Existing: `requireSession` / `enforceRateLimit` / `errorResponse` in `src/features/stays/server/api-guard.ts`; route pattern in `src/app/api/delete-account+api.ts`; `apiUrl()` in `api-url.ts`; `FavoritesProvider` in `src/features/stays/favorites.tsx` (consumers: Search, details screen, Profile).

## Decisions & Tradeoffs
- **Clerk `privateMetadata` through our own API route** (chosen by the user). No new service; deleted with the account; ~8 KB metadata limit per user, so the route caps saved stays at 200 IDs.
- Rejected: private Sanity dataset (CMS as user DB, new token, own deletion cleanup), separate Postgres/Convex (new service for a list of strings), device-only storage (not persistent across devices or reinstall).
- Writes send the full intended state is avoided; the route takes `{id, saved}` and applies it to the stored list server-side, so two quick toggles do not overwrite each other with stale lists.
- Client keeps optimistic UI with rollback and a visible failure; hearts are also cached locally (secure-store on native is not needed: IDs are not secrets, so `expo-secure-store` is skipped; use the same module-level store pattern as the theme preference only if a cache proves necessary, otherwise memory only).

## Step-by-Step Implementation
1. `src/features/stays/server/saved-stays-rules.ts`: Zod schemas (`{id: string max 80, saved: boolean}`), cap constant, pure `applySaved(list, id, saved)` (immutable, dedupes, enforces cap).
2. `src/features/stays/server/saved-stays-server.ts`: read and write `privateMetadata.savedStayIds` with the Clerk backend client; missing key means empty list.
3. `src/app/api/saved-stays+api.ts`: `GET` returns `{ids}`; `PATCH {id, saved}` returns `{ids}`; session checked first, rate limited, user id only from the token.
4. `favorites.tsx`: load on sign-in (ignore while signed out), optimistic toggle, rollback on failure, loading and error states; keep the `stay_favorite_toggled` event unchanged.
5. Profile "Saved" count and Search/details hearts keep working through the same hook; show a quiet error if sync fails.
6. Tests: `node --test` for `applySaved` and the schema (cap, duplicates, bad ids); lint and `tsc`.
7. Deploy: `expo export` + `eas deploy` so the route is live for native builds; update AGENTS.md (Account/Home sections) and graphify.

## Verification
- Heart a stay, reload the app, heart is still set (web, Android emulator; iOS reported as not checked unless run).
- Sign in on a second client: same hearts appear.
- Signed-out request to `/api/saved-stays` returns 401; oversized or malformed body returns 400.
- Unit tests, `npx expo lint`, `npx tsc --noEmit` pass.
- Deleting the account removes the data (it lives on the Clerk user).

## Result
Saved stays persist per guest in Clerk `privateMetadata` through `/api/saved-stays`. Verified: unit tests (5), lint, tsc, 401 without or with a bad token, web heart/reload/unheart, Android showed the web-saved stay, an Android heart reached Clerk and an un-heart removed it. Not checked: iOS.
