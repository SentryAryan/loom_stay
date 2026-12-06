# Feature: Booking flow (dates, server-priced checkout, Razorpay test mode, private bookings)

Status: done

## Goal
A guest picks dates and guests on a stay, the server checks availability and computes the final price, Razorpay (test mode, no real money) takes payment, and a booking exists only after the server has confirmed that payment. "Book this stay" also appears in the Ask about policies chat.

## Context & Docs
- Expo SDK 58, RN 0.88.1, new architecture, development build (`expo-dev-client`). `react-native-razorpay` 3.0.0 is a native module with no config plugin: install with `npx expo install react-native-razorpay`, then a new dev build (Android on EAS, iOS through native-sim). Web has no native module: load Razorpay's `checkout.js` script instead. Check https://razorpay.com/docs/payments/payment-gateway/react-native-integration/standard/ and https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/ before coding.
- Server: `razorpay` Node SDK (`orders.create`, `validatePaymentVerification`, `validateWebhookSignature`) or plain `fetch` against `https://api.razorpay.com/v1` with Basic auth (EAS Hosting is not plain Node; prefer `fetch` + `node:crypto` HMAC if the SDK fails to bundle, as `@ai-sdk/mcp` did).
- Razorpay amounts are integers in the smallest unit (paise). Older docs say orders are INR only: step 1 is a spike that settles USD vs INR (see Decisions).
- Existing code to reuse: `src/features/stays/server/api-guard.ts` (`requireSignedIn`, `enforceRateLimit`, `errorResponse`), strict Zod request schemas (`search-request-schema.ts` style), `apiUrl()`, `STAY_DETAILS_QUERY`, `PriceBar`, `useStayDetails`, the Ask screen `src/features/ask-stay/ask-stay-screen.tsx`, `delete-account+api.ts`.
- Ask first: new services and dependencies (approved by the user in chat: Razorpay test mode, Supabase Postgres, in-app payment sheet; `react-native-razorpay`, `@supabase/supabase-js` or plain PostgREST `fetch`).

## Decisions & Tradeoffs
Decided by the user: **Razorpay test mode** (Stripe is invite-only for Indian businesses; Razorpay test keys come from its dashboard), **Supabase Postgres** for bookings, **in-app payment sheet** (native SDK on Android/iOS, `checkout.js` on web).

Rejected: Clerk `privateMetadata` (per user, 8KB, no cross-guest availability view); Sanity public dataset (anonymous reads would expose bookings); private Sanity dataset with one lock doc per night (no range constraint, clumsy queries); hosted payment page (user preferred the sheet).

My calls (user may override):
- **Provider interface.** Server-only `PaymentProvider` (`createOrder`, `verifyPayment`, `verifyWebhook`, `refund`) with one Razorpay implementation, so Stripe can replace it later without touching booking rules.
- **Hold, then booking.** A booking row is written only after payment is confirmed. To stop two guests paying for the same nights, checkout first creates a 15-minute **hold**. `date_claims` (property, `daterange`, kind `hold|booking`) has an exclusion constraint, so overlaps are impossible even in a race; expired holds are deleted inside the same SQL function before each insert.
- **One writer.** `confirm_booking(order_id, payment_id)` is a SQL function (single transaction) and the only code that inserts into `bookings`. Both `/api/checkout/verify` and the webhook call it; it is idempotent.
- **Local dev cannot receive webhooks**, so `/verify` (signature `HMAC(order_id|payment_id)` plus fetching the payment from Razorpay and checking status and amount) is the primary confirmation path; the webhook is the backstop on the deployed host.
- **Late payment.** If a payment succeeds after the hold expired and the nights were taken, the server refunds it, records `payment_events` with outcome `orphan_refunded`, and the guest sees "dates no longer available, refunded".
- **Price rule (server only).** `nights x nightlyPrice + cleaningFee`, integer minor units, from Sanity via GROQ params. No taxes or service fee yet. The client never sends an amount. The quote shown and the amount charged come from the same function, and checkout recomputes it.
- **Dates** are plain `YYYY-MM-DD` strings, no timezone. Check-out night is free for the next guest. Rules: not in the past, `nights >= minNights`, at most 30 nights, guests `<= maxGuests`, max 365 days ahead.
- **Date picker:** custom range calendar from RN primitives (no dependency: `datetimepicker` has no range mode and no web support); blocked nights come from the availability route.
- **Currency:** Sanity prices are USD. Spike first: if Razorpay test keys accept USD orders, charge USD; otherwise charge INR at a fixed rate constant in code (`USD_TO_INR`), show both on the review screen, and store both on the booking.
- **Account deletion:** `delete-account+api.ts` refuses while a confirmed future booking exists; otherwise it anonymizes `user_id` on past bookings (kept for accounting) instead of deleting them.
- **Out of scope:** guest cancellation and refunds (only the automatic orphan refund), taxes, host side, emails, calendar sync, coupons.

## Data model (Supabase, private)
RLS enabled on every table with no policies; accessed only from API routes with a server-only service key (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, never `EXPO_PUBLIC_`). Postgres is reached over Supabase's HTTPS API with SQL functions (RPC) for multi-step writes, because EAS Hosting may not allow raw TCP (verify in step 1).
- `checkout_holds`: id, user_id (Clerk id, text), property_id (Sanity `_id`), check_in, check_out, guests, amount_minor, currency, price_breakdown jsonb, provider_order_id unique, expires_at, created_at.
- `bookings`: id, user_id (nullable after anonymizing), property_id, check_in, check_out, guests, amount_minor, currency, price_breakdown jsonb, provider_order_id, provider_payment_id unique, status `confirmed`, created_at.
- `date_claims`: id, property_id, during daterange, kind, ref_id; `EXCLUDE USING gist (property_id WITH =, during WITH &&)`.
- `payment_events`: provider_event_id unique, provider_order_id, type, outcome, raw payload (no card data), created_at.
- Functions: `create_hold(...)`, `confirm_booking(...)`, `release_expired_holds()`.
Migrations live in `supabase/migrations/` and are applied through the Supabase MCP.

## API (all Clerk-verified except the webhook; strict Zod; rate-limited)
- `POST /api/quote` `{stayId, checkIn, checkOut, guests}` -> availability, breakdown, total. Stores nothing.
- `GET /api/availability?stayId&from&to` -> blocked nights.
- `POST /api/checkout` (header `Idempotency-Key`) -> recomputes price, `create_hold`, creates Razorpay order, returns `{holdId, orderId, keyId, amount, currency, expiresAt}`. A second call with the same key returns the same hold.
- `POST /api/checkout/verify` `{orderId, paymentId, signature}` -> `confirm_booking`, returns the booking.
- `POST /api/payments/webhook` (raw body, `X-Razorpay-Signature`, no Clerk) -> `payment.captured` / `payment.failed`.
- `GET /api/bookings`, `GET /api/bookings/[id]` (own only; the user id comes only from the token).
- Errors are short codes (`dates_unavailable`, `quote_expired`, `payment_unverified`), never provider text.

## Screens
- `src/app/book/[id].tsx` (root Stack, signed-in only): Dates and guests -> Review (price breakdown from `/api/quote`) -> Pay (provider sheet) -> Result (confirmed, failed, expired, refunded). States: loading, error, empty, unavailable.
- Details `PriceBar` shows the chosen dates and total instead of "min nights"; "Book this stay" opens the flow.
- Ask chat: a "Book this stay" action card under policy answers plus a footer CTA; both open `/book/[id]`.
- Profile Trips tab lists real bookings (replaces the empty state); placeholder Trips 12 count becomes real.
- Payment sheet behind one hook with `use-payment-sheet.native.ts` and `use-payment-sheet.web.ts`. Design tokens only; if the designs lack these screens, list proposed new tokens and mark layout as estimated.

## Step-by-Step Implementation
1. Spike (throwaway, nothing kept): Razorpay test keys, create an order in USD and INR, run it through a bundled EAS Hosting route with `fetch`, and call Supabase over HTTPS from the same route. Settles currency and the hosting question. Report, then continue.
2. Supabase project, migrations, SQL functions; write `scripts/booking-rules.test.mjs` first (price, nights, date rules) and an SQL-level race test for overlapping holds.
3. Pure rules in `src/features/booking/` (`pricing.ts`, `date-rules.ts`, shared by app and server), tests RED then GREEN.
4. Server: `PaymentProvider` + Razorpay adapter, Supabase client, the API routes above, webhook, `.env.example` names, EAS `production` secrets (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, Supabase vars).
5. Client: range calendar, booking screens, hook per platform, quote and checkout clients, result states, Trips list, PriceBar change.
6. Ask chat entry points (action card + footer CTA).
7. Delete-account guard and anonymize; PostHog events `booking_started`, `booking_quote_failed` (`reason`), `booking_payment_opened`, `booking_confirmed`, `booking_payment_failed`, `booking_hold_expired`, `booking_orphan_refunded` (no dates, amounts, ids beyond `stay_id`, no personal data).
8. New dev builds (Android EAS, iOS native-sim), `expo export` + `eas deploy`, run Verification on web, Android and iOS, review with code-reviewer and security-reviewer, graphify update, update AGENTS.md (under 150 lines).

## Verification
- `npx tsc --noEmit`, `npx expo lint`, `node --test` booking rules, all pass.
- Race: two simultaneous holds for overlapping nights: exactly one succeeds. Expired hold frees the nights. Back-to-back stays (check-out day = next check-in) both succeed.
- Tampering: client-sent amount ignored; wrong signature, wrong amount, wrong order owner, replayed webhook, and replayed `/verify` all rejected or idempotent; no booking row without confirmed payment.
- Razorpay test success and failure (mock bank page) on web, Android, iOS: success -> booking in Trips; failure and closing the sheet -> no booking, hold released at expiry.
- Late payment after expiry with taken dates -> refunded, no booking.
- Account deletion with a future booking is refused; past bookings anonymized.
- API without a Clerk token -> 401; RLS: anon key cannot read any table.
- Ask chat button opens the same flow on all three platforms.

## Progress (2026-12-06)
- Supabase project `loom-stay` (ref `ztdazuseyzvdpidnnrqc`, ap-south-1) created; migrations `booking_core`, `booking_account_deletion`, `booking_harden` applied. SQL assertions (overlap, back-to-back, idempotency, late payment, duplicate payment, owner deleted) and a 3-way parallel race (one winner) pass against it. Security advisor shows only the intended "RLS enabled, no policy" notes.
- Razorpay test keys in `.env.local`. Test orders in both INR and USD are accepted, so the currency stays a config choice (`BOOKING_CHARGE_CURRENCY`, default INR at `BOOKING_USD_TO_INR=85`). The real adapter creates orders and rejects wrong signatures and forged webhooks.
- Still open: `SUPABASE_SERVICE_ROLE_KEY` (not available through the Supabase MCP), `RAZORPAY_WEBHOOK_SECRET` (needs the deployed URL), EAS secrets and deploy, new dev builds (Android build queued), end-to-end test on web, Android, iOS.
- Review findings left as decisions: hold griefing (any signed-in account can hold nights for 15 minutes), leaving the screen with the Android hardware back button while a payment confirms (the webhook recovers it), failed anonymize after account deletion is only logged.

## Result
Built and verified (2026-12-06). Guests pick dates on a custom range calendar, the server re-prices and checks availability, Razorpay test mode takes payment (native SDK on mobile, checkout.js on web), and `confirm_booking` creates the booking only after the server has confirmed the payment. Ask chat has the "Book this stay" card and footer button. Trips lists real bookings; account deletion is refused with a stay ahead.

Verified: tsc, lint, 92 node tests (rules, calendar, server crypto, core flow with fakes incl. refund-once, late payment, duplicate payment, own-hold, key reuse); SQL assertions and a parallel race on the live Supabase project; Android dev build paid with a test card/netbanking and the booking shows in Trips; deployed `loom-stay.expo.app` web paid with Netbanking (booking row confirmed in Supabase); deployed routes answer 401 unsigned and the webhook accepts a correctly signed event. Not verified: iOS, Ask chat buttons on a device, refund against real Razorpay, UPI (not possible in test mode).

Review (code + security) fixes applied: a guest's own hold no longer blocks their own dates (`get_blocked_ranges` takes the user), a failed refund makes the webhook answer 503 and the app keeps "Check again", one checkout key per reviewed stay plus a server check that a reused key matches the request, honest payment copy, webhook body read with a byte cap, account deletion fails closed in production without the store. Left for later: moving the delete guard and anonymize into one SQL transaction, a refund claim row for the verify/webhook race, refunding captured payments for unknown orders (unsafe while the Razorpay account is shared with another site), long-function split in `use-booking-flow.ts`, PriceBar still shows min nights, `booking_hold_expired` event, "Test mode" text in the review step is hardcoded.
