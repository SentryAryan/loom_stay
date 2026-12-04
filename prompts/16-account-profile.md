# Feature: Account (Profile tab) screen

Status: done (photo upload and deployed delete route not yet checked)

## Goal
Replace the placeholder Profile tab with the designed Account screen (light and dark), backed by Clerk: show and edit the guest's profile, manage their sessions, sign out, and delete the account safely.

## Context & Docs
Design: `assets/images/prompt-images/designs/Profile@2x.png` + `Profile.dc.html` (exact pixel values; read it when building). Dark values come from `assets/design-systems/v1/dark_mode/DESIGN.md` through existing tokens (no new hex).

Existing auth layer to reuse (nothing replaced):
- `ClerkProvider` + `tokenCache` in `src/app/_layout.tsx`; route guards via `Stack.Protected`; `useUser`/`useClerk` already used in `(tabs)/profile.tsx`.
- `src/features/auth/auth-errors.ts` (`authErrorMessage`, add codes), `password-field.tsx`, `text-field.tsx`, `validation.ts` (password rules), `Button`, `AppText`.
- `src/features/theme/` (Appearance switcher, moves into the new screen as the header sun button + a row).
- `server/api-guard.ts` (`requireSignedIn`, rate limit, `errorResponse`) and `apiUrl()` for the delete route; `@clerk/backend` 3.35.1 already installed.
- `FavoritesProvider` for the Saved count; PostHog events per AGENTS.md.

Clerk facts (installed `@clerk/expo` 4.17.4, verified in `node_modules/@clerk/shared` types, not from memory):
- `useUser()` gives `user` with `firstName`, `lastName`, `fullName`, `imageUrl`, `hasImage`, `passwordEnabled`, `deleteSelfEnabled`, `unsafeMetadata`; `user.update({firstName,lastName,unsafeMetadata})`, `user.updatePassword`, `user.setProfileImage({file})`, `user.getSessions()`, `user.delete()`.
- Sessions: `user.getSessions()` returns sessions with `latestActivity` (device, browser, city, isMobile); `session.revoke()` ends one. Current session id from `useSession()`/`useAuth().sessionId`.
- `useReverification` wraps sensitive calls (password change, session revoke, delete) so Clerk asks the guest to re-confirm; in a custom UI the wrapper needs our own reverification prompt (verify in docs before building; fallback: ask for the current password ourselves via `updatePassword({currentPassword,...})`).
- Instance (development, app loom-stay): first/last name enabled and optional, email code sign-in, password enabled (min 8), device trust on. Google users have no password (`passwordEnabled` false): hide Change password for them.
- `deleteSelfEnabled` depends on the dashboard setting "Allow users to delete their accounts"; the Clerk MCP config keys did not expose it, so the user must confirm it (see You need to).

## Decisions & Tradeoffs
- Header/stats (user choice: real where possible, placeholder rest): name, initials avatar (or Clerk photo), Saved (live favorites count) real; location from `unsafeMetadata.location` (hidden until set; editable in Personal info); Trips (12), Rating (4.9) and the "Loom Explorer" badge are design placeholders kept in one `profile-placeholders.ts` and listed in the report. Note: `unsafeMetadata` is guest-writable, fine for a display location only.
- Rows: Personal info opens a real screen `src/app/account/personal-info.tsx`; Trips row switches to the Trips tab; Payment methods, Notifications and Help & support show an inline "coming soon" note (no `Alert`, web). Free-cancellation card opens the cancellation policy text already used on the details screen if reusable, else "coming soon".
- Photo: add `expo-image-picker` via `npx expo install` (new dependency, approved; needs a new development build and web file input works natively through the same API). Upload with `user.setProfileImage`.
- Account deletion: server route `src/app/api/delete-account+api.ts`: `requireSignedIn` -> rate limit -> `createClerkClient({secretKey}).users.deleteUser(userId)`; body `{confirm:"DELETE"}` validated by Zod. The app calls it with the Clerk bearer token, then clears local state (`posthog.reset()`, in the handler because web reloads) and signs out. Safeguards: danger zone at the bottom of Personal info, typed DELETE confirmation, explains what is lost, deleted only for the signed-in user (id comes from the verified token, never the body), recent-sign-in required (reject sessions older than 10 minutes with a clear "sign in again" message), failures leave the account intact. Needs `CLERK_SECRET_KEY` already in EAS production environment; no new secret. Deploy route with `expo export` then `eas deploy` per AGENTS.md.
- Sessions: "Devices & sessions" list inside Personal info (device, place, last active, "This device"), revoke other sessions one by one or "Sign out of other devices". Revoking the current session is just Sign out.
- Sign out: keep existing handler (PostHog capture + `reset()` first, then `signOut()`); add a confirm-free Sign out row at the bottom of the Account screen (not in the design, placed under the cancellation card, secondary style).
- Dark mode: only tokens (`bg-surface`, `bg-surface-container`, `bg-primary-container`, `text-on-surface-variant`, etc.); the avatar's peach and the cancellation card tint map to the nearest existing tokens (`tertiary-fixed-low` for the card, tertiary container for the avatar); any gap is listed as a proposed token rather than hardcoded.
- Tab bar: stays native (`NativeTabs`), not the mockup's red pill (existing decision).
- All three platforms: no platform-only controls; photo picker, sessions and delete behave the same. Delete route and updates work on web through Clerk's JS.

## Step-by-Step Implementation
1. `npx expo install expo-image-picker` (+ `app.json` plugin permission strings); note a new dev build is needed.
2. Add `src/features/account/`: `profile-header.tsx`, `stats-card.tsx`, `menu-section.tsx`, `menu-row.tsx`, `policy-card.tsx`, `use-account.ts` (name, initials, location, saved count), `profile-placeholders.ts`.
3. Rewrite `src/app/(tabs)/profile.tsx` to match the design; move ThemeSwitcher behind the header sun button (toggle sheet or cycle) and keep the three-way choice reachable; remove the temporary design-system link only when the user wants (leave it under a dev-only condition).
4. Personal info screen: edit first/last name and location (`user.update`), change photo, change password (hidden when `!passwordEnabled`), with `authErrorMessage` additions and loading/error states.
5. Sessions section: `use-sessions.ts` (`getSessions`, `revoke`, refresh), list UI, revoke actions.
6. Delete account: API route + `delete-account-client.ts` + danger-zone UI with typed confirmation; sign-out cleanup; events.
7. PostHog events (snake_case, no personal data): `account_profile_updated`, `account_photo_changed`, `account_password_changed`, `account_session_revoked`, `account_delete_started`, `account_deleted`, `account_signed_out` (exists).
8. Lint, `tsc`, test on web, Android AVD and (where possible) iOS; light and dark; update AGENTS.md and graphify.

## Verification
- `npx expo lint` and `npx tsc --noEmit` pass.
- Unit tests for the delete request schema and `initials`/location helpers (node `--test`, like existing scripts).
- Compare screen with the design in light and dark on the Android AVD (adb screenshots) and web at a phone viewport; list every difference.
- Edit name/location, change photo, change password (email user) and see them update; Google user sees no password section.
- Sign in on a second browser, see it listed, revoke it, confirm it is signed out.
- Delete a throwaway `+clerk_test` user end to end: route returns 200, user gone in Clerk, app returns to onboarding; an unsigned or wrong-confirm request returns 401/400.
- Loading, error and empty states for sessions; offline error message.

## Result
Built on branch feat/account-profile: Account screen, Personal info (profile, photo, password, sessions) and server-side account deletion. `tsc`, `expo lint` and `node --test scripts/account-helpers.test.mjs` pass. Checked on the Android emulator (light and dark) and on web: screen, Personal info, saving a location, sessions list. Delete checked on web with a throwaway +clerk_test user: wrong password gave 403 and kept the account; the right password gave 200, the Clerk user was gone and the app returned to onboarding. Not checked: photo upload (needs a new dev build), iOS, the deployed route, the code-review agent.
