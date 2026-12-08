# Feature: Host companies (Clerk Organizations, roles, owned stays)

Status: done

## Goal
Let a host run a company inside Loom Stay: create a host company, invite staff, give them roles, and see only the stays and bookings that company owns. Guests keep personal accounts and the guest app is unchanged. v1 is read-only for stays and bookings; editing stays and creating stays from the app are out of scope.

## Context & Docs
- Clerk Organizations: https://clerk.com/docs/guides/organizations/overview, `/configure`, `/control-access/roles-and-permissions`, `/control-access/check-access`, `/add-members/invitations`. Hooks reference: `useOrganization`, `useOrganizationList` (`setActive`, `userMemberships`, `userInvitations`), `useUser`.
- Installed `@clerk/expo` is 4.17.4 (`^4.17.4` in `package.json`), `@clerk/backend` 3.35.1. Read the installed `.d.ts` before writing hook code; the Clerk skills were verified against 3.6 only.
- Findings from research (see conversation 2026-12-07):
  - Hooks work on native. Prebuilt org components (`OrganizationSwitcher`, `OrganizationProfile`, `CreateOrganization`, `OrganizationList`) are web only (`@clerk/expo/web`). Native has none, so mobile and web both use our own screens built from the hooks and design tokens (one implementation, three platforms).
  - Session token carries the active organization (`org_id`, `org_role`, `org_slug`, `org_permissions`, custom permissions only; `org:sys_*` permissions are never in the token). Claim names must be confirmed against a real token from this instance (token version may use compact claims): do this in step 2 before writing guards.
  - Dev instance `loom-stay` (`app_3MPPjxbuCACcJORJjvXInLdeMTw`, `ins_3MPPjwvaOtPvcRWH4ctFgEvuCUf`): `organization_settings.enabled=false`, `force_organization_selection=false`, `creator_role=org:admin`, `max_allowed_roles=10`, `slug_disabled=true`, `domains_enabled=false`.
  - Limits: 10 custom roles per instance (free in development, B2B Authentication add-on in production); free plan covers 50 (dev) / 100 (prod) monthly retained organizations (an organization with 2+ members, one of them retained).
  - Role and metadata changes reach the token only after it refreshes.

## Decisions & Tradeoffs
Decided with the user:
- **Membership optional.** Guests and hosts share one Clerk instance. Guests are never sent through organization selection and keep personal accounts. Rejected: membership required (forces every guest to pick an organization) and a separate host app and instance (second codebase).
- **v1 scope:** company, team and own stays (read-only). Rejected for now: editing stays and blocking dates (needs a Sanity write path), team-only.
- **Roles:** `org:admin` (Clerk built-in; owns the company and team), `org:manager` (custom), `org:member` (Clerk built-in, read-only). Custom role is free in development; production needs the B2B Authentication add-on, so confirm that before a production launch.
- **Ownership:** linked by us in Sanity. A new optional string field `clerkOrgId` on the `host` document; we set it by script or in Studio. No self-serve claiming. One host document belongs to at most one organization; one organization may own several host documents.

Defaults I picked (change in review if wrong):
- **Permissions** (custom, `org:<resource>:<action>`): `org:stays:read`, `org:bookings:read`, `org:guests:read` (guest first name). Admin has all three plus Clerk's membership management; Manager has all three; Member has `org:stays:read` and `org:bookings:read` only. Team management uses Clerk's own `org:sys_memberships:*` rules, which Clerk enforces itself when we call `organization.inviteMember` and `membership.update`, so we write no server code for invites or roles.
- **Server is the authority.** Every host route verifies the Clerk token, reads `org_id` and role, loads the host documents whose `clerkOrgId` equals that org id, and answers only for those. The client never sends an organization id or a property id as proof of ownership.
- **No Supabase migration.** Host bookings are `bookings` rows whose `property_id` is one of the owned property ids (Sanity `_id`, `property-<slug>`), read with the service-role key like the guest routes. Rejected: an `org_id` column on `bookings` (a second source of truth that goes stale when ownership changes).
- **Guest privacy:** host booking rows show dates, guests, nights, amount and the guest's first name (Clerk lookup by the stored `user_id`, only with `org:guests:read`). Never email, phone, user id or payment ids.
- **Token staleness:** for the one action that changes money-visible data (none in v1) we would re-check membership with the Backend API; v1 is read-only, so the token's role is trusted, and a removed member loses access when the token refreshes (max about a minute). Accepted.
- **Deleted organization:** no webhook in v1. A deleted organization's id can never match a token again, so its stays simply have no owner. Fails closed. Cleanup of the stale `clerkOrgId` is manual.
- **Public dataset caveat:** the Sanity dataset is public, so `clerkOrgId` is readable by anyone who queries it. Organization ids are identifiers, not secrets, and access is decided by the verified token, so this is acceptable. The guest queries never project the field. Alternative if the user prefers: a private Supabase table `host_organizations(org_id, host_id)` instead of a Sanity field (no schema change, not public). Confirm at approval.

## Step-by-Step Implementation
1. **Clerk instance (needs the user's go-ahead before writing).** Preview with `dry_run`, then enable Organizations with membership optional (personal accounts on), `creator_role=org:admin`, default role `org:member`, `max_allowed_memberships` sensible (for example 25). Create role `org:manager` and the three custom permissions through `patch_instance_config` (read `get_instance_config_schema` first for the exact shape). Re-read the config to confirm. Development instance only; production is a separate later step.
   - **Done 2026-12-07:** Organizations enabled on dev with membership optional, `max_allowed_memberships=25`, `creator_role=org:admin` (Clerk also set `domains_default_role=org:member`, harmless while domains are off).
   - **Plan was wrong about roles:** the instance config schema has only `organization_settings`, no roles or permissions keys, so `org:manager` and the three custom permissions cannot be created through `patch_instance_config`. They must be created in Dashboard > Organizations > Roles and Permissions (dev is free) by hand or by driving the Dashboard in the browser. Waiting on the user's choice.
   - **Dashboard attempt 2026-12-07:** the agent Dashboard session opens the Roles page and the New role form, but Save is refused ("This action isn't available in an agent session"). The user must create the role and permissions by hand: role `Manager` (key `manager`, so `org:manager`, in the initial role set) and custom permissions `org:stays:read`, `org:bookings:read`, `org:guests:read` (Dashboard > Organizations > Roles & Permissions, "Custom permissions" tab), then assign them: Admin gets all three, Manager all three, Member `stays:read` and `bookings:read`.
2. **Token claims (done 2026-12-07).** Real dev token for an org admin is a v2 compact token: `v:2`, `o: {id, rol:"admin" (no "org:" prefix), per:"read", fpm:"1,1,1", slg}`, `fea:"o:bookings,o:guests,o:stays"` (`o:` = org features, in order; `fpm` has one bitmask per org feature over the `per` list, bit j set = `org:<feature>:<per[j]>`). Code reads this shape and falls back to v1 claims (`org_id`, `org_role`, `org_permissions`). Mixed user+org features are unverified (we have no user features). Test fixtures in Clerk dev: user `user_3N8Sg7jkuE4IuVbmDLj5suwNGlA` (`host-admin+clerk_test@example.com`) admin of org `org_3N8SgChMWPaV4gRG3n9Va1xZz5b` ("Test Host Co"); delete them at closeout. Original text: Sign in as a test user in an organization (Clerk MCP `create_test_session` or a dev build), decode a real session token, and record the exact claim names for org id, role and permissions. Write them into this plan.
3. **Server guard.** Extend `src/features/stays/server/api-guard.ts` with `requireHostSession(request, permission)`: verify token, require an active organization, require the permission (custom permissions are in the token; check by role mapping when the claim is role-only), return `{ userId, orgId, role }`. Unit tests for: no token, no active org, wrong role, member lacking `org:guests:read`.
4. **Ownership rules** in `src/features/host/server/host-rules.ts` (pure, tested): `ownedHostIds`, `ownedPropertyIds`, `assertOwnsProperty`. GROQ always takes the org id as a param. Add the optional `clerkOrgId` string field to the `host` schema (additive, no content changes; Studio redeploy; ask before applying). Add a `scripts/link-host-org.mjs` that sets `clerkOrgId` on a host document by id, dry-run by default.
5. **Host API routes** (all `requireHostSession`, rate limited, `errorResponse`, strict Zod on params, deployed with `expo export` + `eas deploy`):
   - `GET /api/host/stays`: owned stays (title, city, photo, price, rating, id).
   - `GET /api/host/bookings?from&to&propertyId`: owned bookings, newest first, capped and paginated; first names only with `org:guests:read`.
6. **Host screens** (custom, tokens only, loading/error/empty states, web + Android + iOS):
   - Entry: Profile gets "Host dashboard" (real, replaces nothing existing). Signed-in guests with no organization see "Become a host" which opens create-company.
   - `host/create`: company name via `useOrganizationList().createOrganization`, then `setActive`.
   - `host/index` (dashboard): organization switcher (own list from `userMemberships`, plus "Switch to guest" which sets no organization), tabs Stays, Bookings, Team.
   - Team tab: members with role, invite by email with role (admin only, uses Clerk's check), change role, remove member, pending invitations with revoke. Signed-in user can also accept invitations from `userInvitations` (a guest invited by email sees them under Profile).
   - Routes under a `host/` root Stack group, signed-in only; no host tab bar (keeps the guest tabs untouched).
7. **Account deletion.** `delete-account+api.ts` refuses with a new `owns_organization` error when the user is the sole admin of an organization that still has other members or any stay with an upcoming booking; the UI explains and points to transferring admin. Anonymize behavior for past bookings is unchanged.
8. **Analytics.** Events (no personal data, no typed text): `host_company_created`, `host_invite_sent` (`role`), `host_role_changed` (`role`), `host_member_removed`, `host_dashboard_opened` (`role`), `host_bookings_viewed`, `host_access_denied` (`reason`).
9. **Docs.** Update `AGENTS.md` (Who owns what, Account, a new Hosts entry; keep under 150 lines) and run the graphify incremental update.

Designs: no host designs exist in `assets/images/prompt-images/designs/`. Before step 6 the user either attaches designs or approves layouts derived from the existing design system (same components as Profile and Search rows). This blocks step 6 only.

## Verification
- Unit tests (`node --import ./scripts/register-ts-resolver.mjs --test`): guard cases from step 3 and ownership rules from step 4, including "an organization cannot read another organization's stays or bookings" and "a guest with no active organization gets 403 on every host route".
- `npx tsc --noEmit` and `npx expo lint` clean.
- Real tokens, three users (admin, manager, member) in one test organization plus a second test organization: each role sees exactly what the permission table says; organization B gets an empty list and 403 for organization A's property ids; a member cannot invite; removing a member blocks them after token refresh.
- Guest regression: a guest with no organization signs in, searches, books and deletes an account exactly as before; no organization selection prompt ever appears.
- Account deletion refusal verified for a sole admin with other members.
- Screens checked on web (phone viewport), Android emulator and iOS (native-sim), light and dark, including loading, error and empty states. Anything unchecked is reported as such.
- Search and Home queries confirmed not to return `clerkOrgId`.

## Result
Built: host companies as Clerk Organizations (membership optional), roles Admin/Manager/Member with custom `stays/bookings/guests` read permissions, `requireHostSession` guard, `/api/host/stays` and `/api/host/bookings` (org taken only from the token, ownership read live from Sanity `host.clerkOrgId`), host dashboard (Stays, Bookings, Team, invite sheet, create company), and account deletion refused with `owns_organization` for the last admin of a company with a team or upcoming bookings. 127 unit tests, tsc and lint clean. Checked on the Android emulator (dark mode) with a real organization and a linked Sanity host. Not checked: web, iOS, light mode, sending an invite, role change and removal, bookings with data. Not built: editing stays, a designed company-switcher sheet, bookings paging past 100, `authorizedParties`. Production needs the Clerk B2B add-on for custom roles and the roles created again by hand in the production instance.
