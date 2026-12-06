// Pure booking rules shared by the app (to preview) and the API routes (to decide). Dates are plain
// "YYYY-MM-DD" strings with no timezone; the check-out day is free for the next guest. Money is
// integer minor units (cents), never floats.

export const MAX_NIGHTS = 30;
export const MAX_ADVANCE_DAYS = 365;
/** How long the nights stay held while the guest pays. */
export const HOLD_MINUTES = 15;

const DAY_MS = 86_400_000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type DateRange = readonly [checkIn: string, checkOut: string];

export interface BookingRequest {
  checkIn: string;
  checkOut: string;
  guests: number;
}

export interface StayLimits {
  minNights: number;
  maxGuests: number;
}

export type StayRuleCode =
  | "invalid_dates"
  | "in_the_past"
  | "below_min_nights"
  | "above_max_nights"
  | "too_far_ahead"
  | "invalid_guests"
  | "too_many_guests";

export type StayCheck = { ok: true; nights: number } | { ok: false; code: StayRuleCode };

export interface PriceBreakdown {
  nights: number;
  nightlyMinor: number;
  subtotalMinor: number;
  cleaningMinor: number;
  totalMinor: number;
}

/** Days since 1970-01-01 for a real calendar date, or null when the text is not one. */
export function parseIsoDate(value: unknown): number | null {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(time)) return null;
  // Date.parse rolls "2026-02-30" into March: only accept dates that round-trip.
  if (new Date(time).toISOString().slice(0, 10) !== value) return null;
  return time / DAY_MS;
}

function dayToIso(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  const from = parseIsoDate(checkIn);
  const to = parseIsoDate(checkOut);
  if (from === null || to === null) return Number.NaN;
  return to - from;
}

/** Every slept night, as dates; the check-out day is not one of them. */
export function listNights(checkIn: string, checkOut: string): string[] {
  const from = parseIsoDate(checkIn);
  const to = parseIsoDate(checkOut);
  if (from === null || to === null || to <= from) return [];
  return Array.from({ length: to - from }, (_, i) => dayToIso(from + i));
}

/** Half-open ranges: back-to-back stays (one's check-out is the other's check-in) do not overlap. */
export function rangesOverlap(a: DateRange, b: DateRange): boolean {
  const [aFrom, aTo, bFrom, bTo] = [a[0], a[1], b[0], b[1]].map(parseIsoDate);
  if (aFrom === null || aTo === null || bFrom === null || bTo === null) return false;
  return aFrom < bTo && bFrom < aTo;
}

/** Checks one request against the stay's limits. `today` is an ISO date passed in so tests and the
 * server decide the clock, not this file. */
export function validateStay(request: BookingRequest, stay: StayLimits, today: string): StayCheck {
  const from = parseIsoDate(request.checkIn);
  const to = parseIsoDate(request.checkOut);
  const now = parseIsoDate(today);
  if (from === null || to === null || now === null || to <= from) return { ok: false, code: "invalid_dates" };
  if (from < now) return { ok: false, code: "in_the_past" };
  const nights = to - from;
  if (nights < stay.minNights) return { ok: false, code: "below_min_nights" };
  if (nights > MAX_NIGHTS) return { ok: false, code: "above_max_nights" };
  if (from - now > MAX_ADVANCE_DAYS) return { ok: false, code: "too_far_ahead" };
  if (!Number.isInteger(request.guests) || request.guests < 1) return { ok: false, code: "invalid_guests" };
  if (request.guests > stay.maxGuests) return { ok: false, code: "too_many_guests" };
  return { ok: true, nights };
}

function toMinor(amount: number): number {
  return Math.round(amount * 100);
}

/** The one price rule: nights x nightly price + cleaning fee. Sanity prices are in whole or
 * fractional dollars; everything returned is integer cents. */
export function computePrice(input: { nightlyPrice: number; cleaningFee: number | undefined; nights: number }): PriceBreakdown {
  const { nightlyPrice, nights } = input;
  const cleaningFee = input.cleaningFee ?? 0;
  const valid =
    Number.isFinite(nightlyPrice) &&
    nightlyPrice >= 0 &&
    Number.isFinite(cleaningFee) &&
    cleaningFee >= 0 &&
    Number.isInteger(nights) &&
    nights >= 1;
  if (!valid) throw new Error("invalid_price_input");
  const nightlyMinor = toMinor(nightlyPrice);
  const cleaningMinor = toMinor(cleaningFee);
  const subtotalMinor = nightlyMinor * nights;
  return { nights, nightlyMinor, subtotalMinor, cleaningMinor, totalMinor: subtotalMinor + cleaningMinor };
}
