import { createClerkClient } from "@clerk/backend";

import { ApiError } from "@/features/stays/server/api-guard";

import { bookingStore, isBookingStoreConfigured } from "@/features/booking/server/booking-store";
import { listOwnedPropertyIds } from "@/features/host/server/host-server";
import { chooseDeleteProof, isRecentSession, organizationBlocksDeletion } from "./delete-account-rules";

const MEMBER_PAGE_SIZE = 100;

type ClerkClient = ReturnType<typeof createClerkClient>;

const failDelete = (): never => {
  throw new ApiError(502, "delete_failed");
};

/** Reads every page of a Clerk list, so a role past the first page is still seen. A failed read stops the deletion. */
async function allPages<T>(read: (offset: number) => Promise<{ data: T[]; totalCount: number }>): Promise<T[]> {
  const items: T[] = [];
  for (let offset = 0; ; offset += MEMBER_PAGE_SIZE) {
    const page = await read(offset).catch(failDelete);
    items.push(...page.data);
    if (page.data.length < MEMBER_PAGE_SIZE || items.length >= page.totalCount) return items;
  }
}

/** True when the user is the last admin of a host company that has a team or bookings ahead. */
async function ownsBlockingOrganization(clerk: ClerkClient, userId: string, hasBookingStore: boolean): Promise<boolean> {
  const mine = await allPages((offset) => clerk.users.getOrganizationMembershipList({ userId, limit: MEMBER_PAGE_SIZE, offset }));
  for (const membership of mine) {
    if (membership.role !== "org:admin") continue;
    const orgId = membership.organization.id;
    const members = await allPages((offset) =>
      clerk.organizations.getOrganizationMembershipList({ organizationId: orgId, limit: MEMBER_PAGE_SIZE, offset }),
    );
    // The caller is excluded by membership id, not by name data that Clerk might leave out.
    const otherMemberRoles = members.filter((member) => member.id !== membership.id).map((member) => member.role);
    const hasUpcomingBookings =
      hasBookingStore && otherMemberRoles.length === 0 && (await bookingStore.hasUpcomingBookingsForProperties(await listOwnedPropertyIds(orgId)));
    if (organizationBlocksDeletion({ otherMemberRoles, hasUpcomingBookings })) return true;
  }
  return false;
}

// Server only. Deletes the signed-in guest's Clerk account. The id comes from the verified token.
// A plain email and password account must prove the password again; an account that signed in with
// Google (or has no password) must have signed in within the last 10 minutes instead, so a stolen
// idle session cannot erase an account.
export async function deleteAccount(input: { userId: string; sessionId: string | null; password?: string }): Promise<void> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) throw new ApiError(503, "unavailable");
  const clerk = createClerkClient({ secretKey });

  const user = await clerk.users.getUser(input.userId).catch(() => null);
  if (!user) throw new ApiError(401, "unauthorized");

  const proof = chooseDeleteProof({
    passwordEnabled: user.passwordEnabled,
    hasExternalAccount: user.externalAccounts.length > 0,
    password: input.password,
  });
  if (proof === "password_required") throw new ApiError(403, "password_required");
  if (proof === "password") {
    const check = await clerk.users.verifyPassword({ userId: input.userId, password: input.password as string }).catch(() => null);
    if (!check?.verified) throw new ApiError(403, "wrong_password");
  } else {
    const session = input.sessionId ? await clerk.sessions.getSession(input.sessionId).catch(() => null) : null;
    if (!session || !isRecentSession(session.createdAt)) throw new ApiError(403, "recent_sign_in_required");
  }

  // A guest with a stay still ahead keeps their account until it is over.
  // Without the booking store the check cannot run, so in production the deletion is refused instead of skipped.
  const hasBookingStore = isBookingStoreConfigured();
  if (!hasBookingStore && process.env.NODE_ENV === "production") throw new ApiError(503, "unavailable");
  if (hasBookingStore && (await bookingStore.hasUpcomingBookings(input.userId))) throw new ApiError(409, "upcoming_bookings");

  if (await ownsBlockingOrganization(clerk, input.userId, hasBookingStore)) throw new ApiError(409, "owns_organization");

  await clerk.users.deleteUser(input.userId).catch(() => {
    throw new ApiError(502, "delete_failed");
  });

  // Past bookings are kept for accounting without the guest's id. The account is already gone, so a
  // failure here is logged (with no personal data) instead of failing the deletion.
  if (hasBookingStore) {
    await bookingStore.anonymizeUser(input.userId).catch(() => console.warn("delete-account: could not anonymize bookings"));
  }
}
