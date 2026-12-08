import { createClerkClient } from "@clerk/backend";

import { SANITY_SEARCH_URL } from "../../stays/sanity-config";
import { ApiError } from "../../stays/server/api-guard";
import { bookingStore } from "../../booking/server/booking-store";
import {
  firstNameOf,
  HOST_OWNED_PROPERTY_IDS_QUERY,
  HOST_STAYS_QUERY,
  propertyIdsToQuery,
  toHostBooking,
  type HostBooking,
} from "./host-rules";

// Server only. Reads what one host organization owns. Queries are the constants in host-rules.ts and
// the organization id is always a param, read live from Sanity (not the CDN cache) so a change of
// ownership takes effect at once.

const TIMEOUT_MS = 15_000;

async function sanityQuery<T>(query: string, params: Record<string, string>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(SANITY_SEARCH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, params }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(502, "unavailable");
  }
  if (!res.ok) throw new ApiError(502, "unavailable");
  const body = (await res.json().catch(() => null)) as { result?: T } | null;
  if (!body || body.result === undefined) throw new ApiError(502, "unavailable");
  return body.result;
}

export async function listOwnedStays(orgId: string): Promise<unknown[]> {
  return sanityQuery<unknown[]>(HOST_STAYS_QUERY, { orgId });
}

export async function listOwnedPropertyIds(orgId: string): Promise<string[]> {
  const ids = await sanityQuery<unknown[]>(HOST_OWNED_PROPERTY_IDS_QUERY, { orgId });
  return ids.filter((id): id is string => typeof id === "string");
}

async function guestFirstNames(userIds: readonly string[]): Promise<Map<string, string | null>> {
  const names = new Map<string, string | null>();
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey || userIds.length === 0) return names;
  try {
    const { data } = await createClerkClient({ secretKey }).users.getUserList({ userId: [...userIds], limit: userIds.length });
    for (const user of data) names.set(user.id, firstNameOf(user.firstName));
  } catch {
    // A failed name lookup only hides names; the bookings themselves are still shown.
  }
  return names;
}

export async function listOwnedBookings(
  orgId: string,
  requestedPropertyId: string | undefined,
  limit: number,
  canSeeGuest: boolean,
): Promise<HostBooking[]> {
  const propertyIds = propertyIdsToQuery(await listOwnedPropertyIds(orgId), requestedPropertyId);
  if (propertyIds.length === 0) return [];
  const rows = await bookingStore.listBookingsForProperties(propertyIds, limit);
  const names = canSeeGuest
    ? await guestFirstNames([...new Set(rows.flatMap((row) => (row.user_id ? [row.user_id] : [])))])
    : new Map<string, string | null>();
  return rows.map((row) => toHostBooking(row, row.user_id ? (names.get(row.user_id) ?? null) : null, canSeeGuest));
}
