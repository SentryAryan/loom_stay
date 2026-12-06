import type { ChargeCurrency } from "./charge";
import { listNights, parseIsoDate } from "./rules";
import type { BlockedRange } from "./types";

// Pure calendar logic: which days exist in a month, which nights are taken, and what a tap does.
// The calendar component only draws what this decides.

export interface Selection {
  checkIn: string | null;
  checkOut: string | null;
}

export interface TapContext {
  today: string;
  /** Nights somebody else has. The check-out day itself may be one of them. */
  blocked: ReadonlySet<string>;
  /** With this set, a finished but too-short range is stretched by a later tap instead of restarted. */
  minNights?: number;
}

const DAY_MS = 86_400_000;

function toIso(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Weeks of 7 cells, Sunday first. A cell is an ISO date, or null outside the month. */
export function monthGrid(year: number, month0: number): (string | null)[][] {
  const first = Date.UTC(year, month0, 1) / DAY_MS;
  const lead = new Date(first * DAY_MS).getUTCDay();
  const length = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  const cells: (string | null)[] = [
    ...Array<null>(lead).fill(null),
    ...Array.from({ length }, (_, i) => toIso(first + i)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

export function blockedNightSet(ranges: readonly BlockedRange[]): Set<string> {
  return new Set(ranges.flatMap((range) => listNights(range.checkIn, range.checkOut)));
}

/** True when every slept night in [checkIn, checkOut) is free. */
export function isRangeFree(checkIn: string, checkOut: string, blocked: ReadonlySet<string>): boolean {
  return listNights(checkIn, checkOut).every((night) => !blocked.has(night));
}

export function rangeIsComplete(selection: Selection): selection is { checkIn: string; checkOut: string } {
  return selection.checkIn !== null && selection.checkOut !== null;
}

function canStartOn(date: string, ctx: TapContext): boolean {
  const day = parseIsoDate(date);
  const today = parseIsoDate(ctx.today);
  return day !== null && today !== null && day >= today && !ctx.blocked.has(date);
}

/** What the selection becomes when the guest taps a day. Invalid taps change nothing. */
export function applyTap(selection: Selection, tapped: string, ctx: TapContext): Selection {
  const restart = (): Selection => (canStartOn(tapped, ctx) ? { checkIn: tapped, checkOut: null } : selection);
  const { checkIn, checkOut } = selection;
  if (checkIn === null) return restart();
  if (checkOut !== null) {
    const isTooShort = ctx.minNights !== undefined && listNights(checkIn, checkOut).length < ctx.minNights;
    if (isTooShort && tapped > checkOut && isRangeFree(checkIn, tapped, ctx.blocked)) return { checkIn, checkOut: tapped };
    return restart();
  }
  if (tapped <= checkIn) return restart();
  if (isRangeFree(checkIn, tapped, ctx.blocked)) return { checkIn, checkOut: tapped };
  return restart();
}

export function formatShortDate(date: string): string {
  const day = parseIsoDate(date);
  if (day === null) return date;
  return new Date(day * DAY_MS).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function formatMonthTitle(year: number, month0: number): string {
  return new Date(Date.UTC(year, month0, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function addDays(date: string, days: number): string {
  const day = parseIsoDate(date);
  return day === null ? date : toIso(day + days);
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function formatMoney(amountMinor: number, currency: ChargeCurrency): string {
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: 2 }).format(amountMinor / 100);
}
