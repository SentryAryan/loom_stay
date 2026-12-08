import { ApiError } from "../../stays/server/api-guard";

import { requireSafePropertyIds, type HostBookingRow } from "../../host/server/host-rules";
import type { ChargeCurrency } from "../charge";
import type { BlockedRange, BookingSummary } from "../types";

// Server only. The private booking tables in Supabase Postgres, reached over its HTTPS API with the
// service-role key (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY). Nothing here ever reaches the app
// bundle. Multi-step writes are SQL functions (supabase/migrations) so each is one transaction.

const TIMEOUT_MS = 15_000;

function readEnv(): { url: string; key: string } {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new ApiError(503, "unavailable");
  return { url: url.replace(/\/$/, ""), key };
}

async function rest<T>(path: string, init: { method: "GET" | "POST" | "PATCH"; body?: unknown; prefer?: string }): Promise<T> {
  const { url, key } = readEnv();
  let res: Response;
  try {
    res = await fetch(`${url}/rest/v1/${path}`, {
      method: init.method,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(init.prefer ? { Prefer: init.prefer } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new ApiError(502, "unavailable");
  }
  if (!res.ok) {
    const error = (await res.json().catch(() => null)) as { message?: string; code?: string } | null;
    // The SQL functions raise this exact word when the exclusion constraint says the nights are taken.
    if (error?.message === "dates_unavailable") throw new ApiError(409, "dates_unavailable");
    console.warn("booking-store: Supabase responded", res.status, error?.code ?? "");
    throw new ApiError(502, "unavailable");
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** False when no booking database is set up (local development), so nothing can have been booked. */
export function isBookingStoreConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

const rpc = <T>(name: string, args: Record<string, unknown>) => rest<T>(`rpc/${name}`, { method: "POST", body: args });

export interface HoldRecord {
  id: string;
  userId: string;
  propertyId: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  amountMinor: number;
  currency: ChargeCurrency;
  providerOrderId: string | null;
  expiresAt: string;
}

interface HoldRow {
  id: string;
  user_id: string;
  property_id: string;
  check_in: string;
  check_out: string;
  guests: number;
  amount_minor: number;
  currency: ChargeCurrency;
  provider_order_id: string | null;
  expires_at: string;
}

const toHold = (row: HoldRow): HoldRecord => ({
  id: row.id,
  userId: row.user_id,
  propertyId: row.property_id,
  checkIn: row.check_in,
  checkOut: row.check_out,
  guests: row.guests,
  amountMinor: Number(row.amount_minor),
  currency: row.currency,
  providerOrderId: row.provider_order_id,
  expiresAt: row.expires_at,
});

interface BookingRow {
  id: string;
  property_id: string;
  check_in: string;
  check_out: string;
  guests: number;
  amount_minor: number;
  currency: ChargeCurrency;
  created_at: string;
}

const BOOKING_COLUMNS = "id,property_id,check_in,check_out,guests,amount_minor,currency,created_at";

const toBooking = (row: BookingRow): BookingSummary => ({
  id: row.id,
  stayId: row.property_id,
  checkIn: row.check_in,
  checkOut: row.check_out,
  guests: row.guests,
  amountMinor: Number(row.amount_minor),
  currency: row.currency,
  createdAt: row.created_at,
});

export type ConfirmOutcome =
  | "confirmed"
  | "already_confirmed"
  | "unknown_order"
  | "owner_deleted"
  | "duplicate_payment"
  | "amount_mismatch"
  | "dates_taken";

export interface DateBlock {
  id: string;
  checkIn: string;
  checkOut: string;
}

export interface DateConflict {
  checkIn: string;
  checkOut: string;
  kind: "booking" | "hold" | "block";
}

export const bookingStore = {
  /** Nights taken by bookings and by other guests' live holds. The asking guest's own hold does not count. */
  async blockedRanges(propertyId: string, from: string, to: string, userId: string): Promise<BlockedRange[]> {
    const rows = await rpc<{ check_in: string; check_out: string }[]>("get_blocked_ranges", { p_property: propertyId, p_from: from, p_to: to, p_user: userId });
    return rows.map((row) => ({ checkIn: row.check_in, checkOut: row.check_out }));
  },

  /** Blocks nights for a host. Returns the new block's id, or the ranges in the way (bookings, live holds, other blocks). */
  async blockDates(propertyId: string, checkIn: string, checkOut: string): Promise<{ blockId: string } | { conflicts: DateConflict[] }> {
    const rows = await rpc<{ block_id: string | null; conflict_check_in: string | null; conflict_check_out: string | null; conflict_kind: string | null }[]>("block_dates", {
      p_property: propertyId,
      p_check_in: checkIn,
      p_check_out: checkOut,
    });
    const first = rows[0];
    if (!first) throw new ApiError(502, "unavailable");
    if (first.block_id) return { blockId: first.block_id };
    return {
      conflicts: rows.map((row) => ({
        checkIn: row.conflict_check_in ?? "",
        checkOut: row.conflict_check_out ?? "",
        kind: row.conflict_kind === "booking" || row.conflict_kind === "block" ? row.conflict_kind : "hold",
      })),
    };
  },

  /** Removes one block of the stay. False when it is not there. */
  async unblockDates(propertyId: string, blockId: string): Promise<boolean> {
    return rpc<boolean>("unblock_dates", { p_property: propertyId, p_block_id: blockId });
  },

  /** The stay's blocks that have not ended, soonest first. */
  async listBlocks(propertyId: string): Promise<DateBlock[]> {
    const rows = await rpc<{ block_id: string; check_in: string; check_out: string }[]>("list_date_blocks", { p_property: propertyId });
    return rows.map((row) => ({ id: row.block_id, checkIn: row.check_in, checkOut: row.check_out }));
  },

  async createHold(input: {
    userId: string;
    propertyId: string;
    checkIn: string;
    checkOut: string;
    guests: number;
    amountMinor: number;
    currency: ChargeCurrency;
    breakdown: unknown;
    idempotencyKey: string;
    holdMinutes: number;
  }): Promise<string> {
    const rows = await rpc<{ hold_id: string }[]>("create_hold", {
      p_user: input.userId,
      p_property: input.propertyId,
      p_check_in: input.checkIn,
      p_check_out: input.checkOut,
      p_guests: input.guests,
      p_amount_minor: input.amountMinor,
      p_currency: input.currency,
      p_breakdown: input.breakdown,
      p_idempotency_key: input.idempotencyKey,
      p_hold_minutes: input.holdMinutes,
    });
    const id = rows[0]?.hold_id;
    if (!id) throw new ApiError(502, "unavailable");
    return id;
  },

  async getHold(holdId: string): Promise<HoldRecord | null> {
    const rows = await rest<HoldRow[]>(`checkout_holds?id=eq.${encodeURIComponent(holdId)}&select=*`, { method: "GET" });
    return rows[0] ? toHold(rows[0]) : null;
  },

  async getHoldByOrder(orderId: string): Promise<HoldRecord | null> {
    const rows = await rest<HoldRow[]>(`checkout_holds?provider_order_id=eq.${encodeURIComponent(orderId)}&select=*`, { method: "GET" });
    return rows[0] ? toHold(rows[0]) : null;
  },

  /** Attaches the provider order to a hold, only if it has none yet. False when another request got there first. */
  async attachOrder(holdId: string, orderId: string): Promise<boolean> {
    const rows = await rest<unknown[]>(`checkout_holds?id=eq.${encodeURIComponent(holdId)}&provider_order_id=is.null`, {
      method: "PATCH",
      body: { provider_order_id: orderId },
      prefer: "return=representation",
    });
    return rows.length > 0;
  },

  async confirm(input: { orderId: string; paymentId: string; amountMinor: number; currency: ChargeCurrency }): Promise<{ outcome: ConfirmOutcome; bookingId: string | null }> {
    const rows = await rpc<{ outcome: ConfirmOutcome; booking_id: string | null }[]>("confirm_booking", {
      p_order_id: input.orderId,
      p_payment_id: input.paymentId,
      p_amount_minor: input.amountMinor,
      p_currency: input.currency,
    });
    const row = rows[0];
    if (!row) throw new ApiError(502, "unavailable");
    return { outcome: row.outcome, bookingId: row.booking_id };
  },

  async getBooking(bookingId: string): Promise<(BookingSummary & { userId: string | null }) | null> {
    const rows = await rest<(BookingRow & { user_id: string | null })[]>(
      `bookings?id=eq.${encodeURIComponent(bookingId)}&select=${BOOKING_COLUMNS},user_id`,
      { method: "GET" },
    );
    return rows[0] ? { ...toBooking(rows[0]), userId: rows[0].user_id } : null;
  },

  async listBookings(userId: string): Promise<BookingSummary[]> {
    const rows = await rest<BookingRow[]>(
      `bookings?user_id=eq.${encodeURIComponent(userId)}&select=${BOOKING_COLUMNS}&order=check_in.desc&limit=100`,
      { method: "GET" },
    );
    return rows.map(toBooking);
  },

  /** Bookings for a host organization's stays, newest stay dates first. Ids are checked before they enter the filter. */
  async listBookingsForProperties(propertyIds: readonly string[], limit: number): Promise<HostBookingRow[]> {
    const safeIds = requireSafePropertyIds(propertyIds);
    if (safeIds.length === 0) return [];
    const list = safeIds.map((id) => `"${id}"`).join(",");
    const rowLimit = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 100) : 50;
    return rest<HostBookingRow[]>(
      `bookings?property_id=in.(${encodeURIComponent(list)})&select=id,property_id,user_id,check_in,check_out,guests,amount_minor,currency&order=check_in.desc&limit=${rowLimit}`,
      { method: "GET" },
    );
  },

  /** True when any of these stays has a booking whose check-out is today or later. */
  async hasUpcomingBookingsForProperties(propertyIds: readonly string[]): Promise<boolean> {
    const safeIds = requireSafePropertyIds(propertyIds);
    if (safeIds.length === 0) return false;
    const list = safeIds.map((id) => `"${id}"`).join(",");
    const today = new Date().toISOString().slice(0, 10);
    const rows = await rest<unknown[]>(
      `bookings?property_id=in.(${encodeURIComponent(list)})&check_out=gte.${today}&select=id&limit=1`,
      { method: "GET" },
    );
    return rows.length > 0;
  },

  async hasUpcomingBookings(userId: string): Promise<boolean> {
    return rpc<boolean>("has_upcoming_bookings", { p_user: userId });
  },

  /** Removes the guest's id from kept bookings and drops unpaid holds. Run after the account is deleted. */
  async anonymizeUser(userId: string): Promise<void> {
    await rpc("anonymize_user", { p_user: userId });
  },

  async hasEvent(eventId: string): Promise<boolean> {
    const rows = await rest<unknown[]>(`payment_events?provider_event_id=eq.${encodeURIComponent(eventId)}&select=provider_event_id`, { method: "GET" });
    return rows.length > 0;
  },

  /** Keeps a log of what the provider told us. A repeat of the same event id is ignored. */
  async recordEvent(event: { eventId: string; orderId: string | null; type: string; outcome: string; payload: unknown }): Promise<void> {
    await rest(`payment_events?on_conflict=provider_event_id`, {
      method: "POST",
      body: { provider_event_id: event.eventId, provider_order_id: event.orderId, type: event.type, outcome: event.outcome, payload: event.payload },
      prefer: "resolution=ignore-duplicates,return=minimal",
    });
  },
};
