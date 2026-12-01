# Feature: Property Details

Status: done

## Goal
A guest taps a stay on Home or Search and sees its details screen, built from the design and filled with live Sanity data: photo gallery, title, place, rating, key amenities, cancellation policy and house rules (text word for word, with its source), host, and a price bar. "Book this stay" shows a "coming soon" message. Opening a stay is tracked in PostHog.

## Context & Docs
- Parent: ARY-116, task ARY-117. Design: `assets/images/prompt-images/designs/Property details@2x.png` and `property-details.dc.html` (390 x 844 frame). Design system: `assets/design-systems/v1/{light,dark}_mode/DESIGN.md`.
- Expo `~58.0.26`. Router docs read at docs.expo.dev (`/router/basics/navigation.md`: dynamic routes, `useLocalSearchParams`; `/router/advanced/stack.md`: Stack options). `typedRoutes` is on, so a new route file needs Metro running to regenerate `.expo/types/router.d.ts` before `tsc` passes.
- `src/features/stays/use-stays.ts` / `sanity-stay.ts` show the Sanity read pattern (public GROQ over the CDN, no token, 10s timeout, loading/error/empty states). `StayCard` and `StayRow` already take `onPress` and do nothing today.
- Sanity schema (read only, no change): `property` has `title, summary, description, highlights, images[{alt, asset}], amenities, petsAllowed, maxGuests, bedrooms, beds, baths, city, region, country, rating, reviewCount, nightlyPrice, cleaningFee, minNights`, references `host`, `cancellationPolicy`, `houseRules` (a single reference, not an array) and `checkInOut`. `policy` has `title, kind, summary, body, rules[], checkInTime, checkOutTime`. `host` has `name, photo{alt}, superhost, responseRate, responseTime, hostingSince, languages, bio`. All 30 properties, 10 hosts and 9 policies exist, so there is **no content gap**; nothing needs a schema change.
- AGENTS.md rules that apply: policy text is shown word for word with its source; exact values are GROQ params; no nested `Pressable`; `aria-hidden` on web; the web CORS origin is already allowed; `expo-image` takes no `className`; tokens only (no hex, no font sizes); no typed text or personal data in PostHog.

## Decisions & Tradeoffs
1. **Route `src/app/stay/[id].tsx`**, `id` = the Sanity `_id` (`property-<slug>`, already on every `Stay`). Registered in the root layout inside the signed-in `Stack.Protected`, `headerShown: false`, default push animation. It sits above `(tabs)`, so the tab bar is hidden on the details screen, as in the design (bottom bar is the price bar). Back uses `router.back()`, and falls back to `router.navigate("/home")` when there is no history (web deep link or reload).
2. **One query by id**: `*[_type == "property" && _id == $id][0]{...}` with `$id` as a param (`?$id="..."` on the CDN host). A missing document gives a "Stay not found" state with a back button. The projection expands the three policy references and the host with `->`. It lives in a new `src/features/stay-details/` folder: `sanity-stay-details.ts` (projection, raw type, `toStayDetails`), `use-stay-details.ts` (hook with per-id module cache, 10s timeout, loading/error/not-found/ready, retry; the cache is never read during render because React Compiler memoizes it, same as `use-search-results.ts`), and the UI components.
3. **Gallery**: a horizontal paging `FlatList` (full-width, 300pt tall, `pagingEnabled`) with the "n / N" counter pill from the design. Images are `expo-image` inside sized Views. Sanity image URLs get the same `?auto=format&fit=crop&w=1200&h=900&q=80` parameters as cards. With one photo the pill still shows "1 / 1".
4. **Amenity row**: the design's row has 4 items. We show the first 4 of the stay's amenities (with "Pet Friendly" inserted third when `petsAllowed`, matching the rule in `toStay`). Labels come from the Sanity amenity titles (so "Wi-Fi", not the mock's "Fast Wi-Fi"). Icons are Ionicons, not the mock's custom SVGs (AGENTS.md: icons come from the icon library). A details-only map covers all 13 Sanity amenity ids; it does **not** touch `stays.ts`, so Search filters stay as they are.
5. **Policy cards (two cards in the design)**:
   - "Free cancellation" card shows the cancellation policy `title` as heading and its `summary` as the line under it (word for word, not the mock's fixed "Free cancellation / 7 days"). Pressing it opens the full policy `body` inline (accordion), with the source line "Source: Moderate cancellation policy, Loom Stay policy".
   - "Ask about policies" card (title and subtitle from the design) opens the house-rules `rules` list and `body`, and the check-in/check-out text, each under its own source line. The real question-and-answer feature is a later task, so this card is a disclosure, not a chat. Both cards are single `Pressable`s with `accessibilityState.expanded`.
6. **Host row**: avatar (host photo, falls back to the initial on `tertiary-fixed-dim` as in the design), "Hosted by {name}", and a star + "Superhost" line when `superhost`, otherwise "Hosting since {year}". The row's chevron opens nothing (no host screen exists); it is rendered without the chevron and without press state to avoid a dead control. (The design shows a chevron; this is a listed difference.)
7. **Below the host row** (the design frame is clipped by the price bar, so the page scrolls): "About this stay" with the Sanity `description`, then `highlights` as a list, then a facts line (`maxGuests` guests, bedrooms, beds, baths). Not in the design image; added because the task asks for stay fields and the frame implies scroll. Easy to remove if unwanted.
8. **Price bar**: `$289 / night` and a total line. There are no dates yet, so the total is for the stay's minimum nights: `price x minNights + cleaningFee`, shown as `$X total for N nights`. (The mock's "$867 total" is 3 x $289 with no fee.) Fixed to the bottom with safe-area padding, white (`surface-container-lowest`) with `shadow-level-4`.
9. **Book this stay**: a `Button`-style pill that shows an inline "Booking is coming soon" message above the price bar for 3s (a `Text` with `accessibilityLiveRegion="polite"`), not `Alert` (Alert does not work on web). Fires `stay_book_tapped` (property: `stay_id`).
10. **Share and heart**: Heart toggles a favorite. Favorites live today in `search.tsx` state; I lift them into a tiny `FavoritesProvider` (`src/features/stays/favorites.tsx`, mounted in the root layout) so the heart on the details screen and the hearts in Search agree. `stay_favorite_toggled` stays as is. Share uses `Share.share({ message })` with the title and place (no public URL exists yet); where sharing is unavailable (web without `navigator.share`) the call is caught and nothing happens. `Share` is in React Native, so no new dependency.
11. **Opening a stay**: `StayCard` and `StayRow` call `router.push({ pathname: "/stay/[id]", params: { id } })` through an `onPress` the screens pass (home.tsx, search.tsx), with a `source` for tracking (`home` or `search`). Press scale already exists.
12. **No new dependency, no schema change, no API route.** The read is public GROQ like Home.

## Design (mapped to tokens)
All values from `property-details.dc.html`; 390pt frame; `1pt = 1px`.

| Element | Design value | Token / class |
|---|---|---|
| Page | bg #fbf8ff | `bg-surface` |
| Hero | 390 x 300, gradient scrim bottom (transparent 55% to 25% dark) | `h-75` image + scrim overlay via `experimental_backgroundImage` and `colors.scrim` like `StayCard` |
| Hero buttons (back, share, heart) | 52 round, white, top 20 / side 20, gap 10, icon 22 stroke | `size-13 rounded-full bg-surface-container-lowest`, Ionicons `chevron-back`, `share-outline`, `heart-outline`/`heart` (top uses `insets.top + 20`) |
| Counter pill | right 20, top 252, h32, px14, bg dark 82%, white 13 / 600 | `h-8 px-3.5 rounded-full`, text `labelMd` `text-on-scrim`; **proposed token** `--color-glass-darker: rgba(15, 23, 42, 0.82)` (same in both themes, like `glass-dark`) |
| Sheet | top 276 (overlaps hero by 24), radius 24 top, px 20, pt 24, gap 14 | `-mt-6 rounded-t-xl bg-surface px-5 pt-lg gap-3.5` |
| Title | 26 / 30, 800, -0.65 | `headlineXl` is 24 / 30 / 700, so **proposed text style** `type-headline-2xl` (26 / 30, 800, -0.65px). Font file: `PlusJakartaSans_800ExtraBold` (already loaded) |
| Place line | 15 / 500, pin icon 18 | `headlineSm` + `location-outline` 18, `text-on-surface` |
| Rating box | px16 py8 radius 16, bg #f1f5f9; star 18 gold + "4.9" 18 / 700; "(342)" 13 #64748b | `rounded-lg bg-surface-container px-4 py-2`; star `secondary-container`; `priceDisplay` numeric; `labelMd text-on-surface-variant` |
| Amenity row | 4 items spaced between, icon 26, label 13 / 500, pb14, bottom border #e2e8f0 | `labelMd`, `border-b border-surface-container-high` |
| Policy cards | radius 20, bg #dae2fd, min-h 80 / 68, padding 12 16 12 12, gap 14, title 17 / 700, sub 13 / 18 #3f465c | `rounded-2xl` (proposed 20px), `bg-tertiary-fixed`, title `headlineMd` (17 / 22 / 600; design says 700, listed difference), sub `bodyMd` (14 / 20, nearest existing; design 13 / 18), colors `text-on-tertiary-fixed` / `text-on-tertiary-fixed-variant` |
| Icon tile (card 1) | 52 round-rect radius 16, bg #eef1fd | `size-13 rounded-lg`, bg **proposed token** `--color-tertiary-fixed-low: #eef1fd` (dark: derived, see below) |
| Host row | top border, pt 12, avatar 56 round bg #bec6e0, initial 18 / 700, name 17 / 700, sub 14 #64748b with 14 gold star | `border-t border-surface-container-high`, `size-14 rounded-full bg-tertiary-fixed-dim`, `headlineMd`, `bodyMd text-on-surface-variant` |
| Price bar | h96 + safe area, px20 pt12 pb16, white, top border, shadow `0 -8px 32px` | `bg-surface-container-lowest border-t border-surface-container-high shadow-level-4` |
| Price | 26 / 800 "$289" + 15 / 400 "/ night"; total 15 / 20 #64748b | `type-headline-2xl` numeric + `bodyMd` for "/ night"; total line `headlineSm` color `text-on-surface-variant` (15 / 20; weight 600 vs design 400, listed difference) |
| Book button | flex-grow, max 190, h60, full radius, bg #e21e4a, text 17 / 700 | `Button size="lg"` with `className="h-15 max-w-47.5 flex-1"`; `bg-primary-container`, `headlineMd` |

Radius 20 has no token (`radius-lg` 16, `radius-xl` 24), so `--radius-2xl: 20px` is proposed.

Proposed new tokens (to add to `global.css` and `src/theme/colors.ts` where it mirrors colors): `--color-glass-darker`, `--color-tertiary-fixed-low` (light `#eef1fd`; dark: same ratio over the dark `tertiary-fixed`, picked on device), `--radius-2xl: 20px`, `type-headline-2xl`. Where an existing text style is close but not exact (card subtitle 13 / 18, "$867 total" weight 400, card title weight 700) I reuse the existing style and list the difference at close-out instead of adding more styles. All values are read from the HTML; none are estimated from the PNG.

States: loading (grey skeleton blocks with the real layout, no shimmer), error (message + "Try again" + back), not found (message + back), ready. The hero buttons show in every state.

Dark mode follows tokens; the price bar, sheet and cards use the dark values of the same tokens.

## Events (PostHog, `posthog?.capture`, snake_case, no text, no personal data)
- `stay_opened` `{ stay_id, source: "home" | "search" | "link", category }` once per opened stay (guarded by a ref keyed by id, fires when the details load; React StrictMode safe). `stay_id` is a public Sanity document id, not personal data. `category` is a fixed enum.
- `stay_book_tapped` `{ stay_id }`.
- `stay_policy_toggled` `{ stay_id, policy: "cancellation" | "house_rules", is_open }`.
- Existing `stay_favorite_toggled` is reused (add `source: "details"` only).
- `stay_details_failed` `{ reason: "error" | "not_found" }` once per attempt.

## Step-by-Step Implementation
1. `global.css` + `src/theme/colors.ts`: add the proposed tokens.
2. `src/features/stay-details/`: `sanity-stay-details.ts` (GROQ with `$id`, raw type, `toStayDetails`, amenity label/icon map, price math), `use-stay-details.ts`, `gallery.tsx`, `policy-card.tsx`, `host-row.tsx`, `price-bar.tsx`, `stay-details-screen.tsx`, `stay-details-events.ts`.
3. `src/features/stays/favorites.tsx` (provider + hook), mount in `_layout.tsx`; move the favorites state out of `search.tsx`.
4. `src/app/stay/[id].tsx` (thin route) and the `Stack.Screen name="stay/[id]"` entry inside the signed-in `Stack.Protected`.
5. Wire `StayCard` and `StayRow` presses in `home.tsx` and `search.tsx`.
6. Add events. Update AGENTS.md (routes, Home/Search bullet "Cards and rows do nothing on press yet", Analytics bullet; stay under 150 lines).
7. Run lint and `tsc`, run the live GROQ query for several ids (with and without `petsAllowed`, a Superhost and a non-Superhost), try the web build at a phone-sized viewport if the browser tooling works here, and write the device-check prompt for the requester.

## Verification
- `npx expo lint` and `npx tsc --noEmit` pass (known pre-existing `global.css` import error is the only allowed one).
- Live Sanity: the details query returns host, cancellation policy, house rules and check-in/out for all 30 ids; none returns `null` for a required reference.
- Web at 390 x 844: Home card opens the screen, Search row opens it, back works, reload on `/stay/<id>` still shows the stay, "Book this stay" shows the message, no nested-button hydration warning in the console.
- Not checkable here (no AVD, no Mac): Android and iOS rendering, share sheet, hero gesture. The PR description carries a paste-ready prompt for the requester's local Claude Code session.

## Result
The details screen is built and wired to live Sanity data; Home cards and Search rows open it. Files: new `src/app/stay/[id].tsx`, `src/features/stay-details/*` (query and mapping, hook, gallery, disclosure card, policy text, host row, price bar, screen, amenities, `open-stay.ts`), `src/features/stays/favorites.tsx`; changed `_layout.tsx` (route, provider), `home.tsx`, `search.tsx`, `global.css`, `src/theme/*`, `AGENTS.md`.

Verified: `npx expo lint` clean; `npx tsc --noEmit` shows only the pre-existing `global.css` import error; `npx expo export --platform web` bundles; live Sanity query via `toStayDetails` for all 30 stays: every one has host, cancellation, house rules (with rules list) and check-in/out, 13 have pets, 21 Superhosts, an unknown id maps to not found, and the first stay totals 3 x 245 + 90 = 825.

Not verified: rendering on web, Android and iOS. The app needs a Clerk session (no `.env.local` or sign-in here) and there is no AVD or Mac. Differences from the design to check on a device: card titles use weight 600 (design 700), card subtitle is 14 / 20 (design 13 / 18), "total" line and the Book button text use `headlineSm` (design 400 and 17 / 700), host row has no chevron, hero buttons scroll-fixed over the photo, amenity icons are Ionicons not the mock's SVGs, dark mode tertiary-fixed-low `#bffcde` is a guess.
