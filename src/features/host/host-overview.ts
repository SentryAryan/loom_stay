import { isUpcomingBooking } from "./host-format";
import type { HostBooking } from "./types";

// The three numbers on the Bookings tab, computed from the bookings the host already sees. Pure.

export interface HostOverview {
  /** Bookings not yet over (through their check-out day), like the "Upcoming" filter. */
  upcoming: number;
  /** Nights of any booking that fall inside the current month. */
  nightsThisMonth: number;
  /** Amount of the bookings that check in this month, per currency in minor units (a host may have more than one). */
  amountThisMonth: { currency: string; amountMinor: number }[];
}

const MS_PER_DAY = 86_400_000;

/** Number of nights of [checkIn, checkOut) that fall in the month `YYYY-MM`. */
export function nightsInMonth(booking: { checkIn: string; checkOut: string }, month: string): number {
  const monthStart = Date.parse(`${month}-01T00:00:00Z`);
  const start = new Date(monthStart);
  const monthEnd = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1);
  const from = Math.max(Date.parse(`${booking.checkIn}T00:00:00Z`), monthStart);
  const to = Math.min(Date.parse(`${booking.checkOut}T00:00:00Z`), monthEnd);
  return Math.max(0, Math.round((to - from) / MS_PER_DAY));
}

/** `todayIsoDate` is `YYYY-MM-DD` in the host's own day, passed in so the result is testable. */
export function computeOverview(bookings: readonly HostBooking[], todayIsoDate: string): HostOverview {
  const month = todayIsoDate.slice(0, 7);
  const amounts = new Map<string, number>();
  let upcoming = 0;
  let nights = 0;
  for (const booking of bookings) {
    if (isUpcomingBooking(booking, todayIsoDate)) upcoming += 1;
    nights += nightsInMonth(booking, month);
    if (booking.checkIn.startsWith(month)) amounts.set(booking.currency, (amounts.get(booking.currency) ?? 0) + booking.amountMinor);
  }
  return {
    upcoming,
    nightsThisMonth: nights,
    amountThisMonth: [...amounts].map(([currency, amountMinor]) => ({ currency, amountMinor })).sort((a, b) => a.currency.localeCompare(b.currency)),
  };
}
