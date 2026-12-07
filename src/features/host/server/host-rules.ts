import { z } from "zod";

import { ApiError } from "../../stays/server/api-guard";

// Server only. Pure rules for what a host organization may see. The organization id always comes
// from the verified token (host-claims.ts), never from the request, and a property the organization
// does not own is answered exactly like one that does not exist.

/** GROQ for the stays a host organization owns. `$orgId` is always passed as a param. */
// Drafts are excluded by id so an unpublished edit in Studio can never grant or widen access.
const OWNED = `_type == "property" && !(_id in path("drafts.**")) && host->clerkOrgId == $orgId && host->_id != null`;

export const HOST_OWNED_PROPERTY_IDS_QUERY = `*[${OWNED}]._id`;

export const HOST_STAYS_QUERY = `*[${OWNED}] | order(title asc) {
  "id": _id, title, city, "state": region, country, category, rating, reviewCount,
  "pricePerNight": nightlyPrice, "imageUri": images[0].asset->url, "imageAlt": images[0].alt
}`;

const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 50;

export const hostBookingsQuerySchema = z
  .object({
    propertyId: z.string().regex(/^property-[a-z0-9-]{1,100}$/).optional(),
    limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  })
  .strict();

export type HostBookingsQuery = z.infer<typeof hostBookingsQuerySchema>;

const SAFE_PROPERTY_ID = /^[A-Za-z0-9_-]{1,120}$/;

/**
 * Property ids go into a PostgREST `in.(...)` filter, so every one must be a plain Sanity id. A bad id
 * stops the request: silently dropping it would hide its bookings, and for the account-deletion check
 * would let someone delete an account whose company still has bookings ahead.
 */
export function requireSafePropertyIds(ids: readonly string[]): string[] {
  if (!ids.every((id) => SAFE_PROPERTY_ID.test(id))) throw new ApiError(502, "unavailable");
  return [...ids];
}

/** The property ids to read bookings for: every owned stay, or just the requested one if it is owned. */
export function propertyIdsToQuery(owned: readonly string[], requested: string | undefined): string[] {
  if (requested === undefined) return [...owned];
  if (!owned.includes(requested)) throw new ApiError(404, "not_found");
  return [requested];
}

export interface HostBookingRow {
  id: string;
  property_id: string;
  user_id: string | null;
  check_in: string;
  check_out: string;
  guests: number;
  amount_minor: number | string;
  currency: string;
}

export interface HostBooking {
  id: string;
  propertyId: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  amountMinor: number;
  currency: string;
  guestFirstName: string | null;
}

const MS_PER_DAY = 86_400_000;

function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / MS_PER_DAY);
}

export function firstNameOf(fullName: string | null | undefined): string | null {
  const first = fullName?.trim().split(/\s+/)[0];
  return first ? first : null;
}

/** Builds the only shape a host sees. Picks fields one by one so a new column never leaks. */
export function toHostBooking(row: HostBookingRow, firstName: string | null, canSeeGuest: boolean): HostBooking {
  return {
    id: row.id,
    propertyId: row.property_id,
    checkIn: row.check_in,
    checkOut: row.check_out,
    nights: nightsBetween(row.check_in, row.check_out),
    guests: row.guests,
    amountMinor: Number(row.amount_minor),
    currency: row.currency,
    guestFirstName: canSeeGuest && row.user_id !== null ? firstName : null,
  };
}
