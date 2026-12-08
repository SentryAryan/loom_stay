import { formatShortDate } from "../booking/calendar-model";
import type { ChargeCurrency } from "../booking/charge";

// What the host screens say, kept free of React so it can be unit tested.

export type HostRole = "org:admin" | "org:manager" | "org:member";

export interface RoleOption {
  key: HostRole;
  label: string;
  description: string;
}

export const ROLE_OPTIONS: readonly RoleOption[] = [
  { key: "org:admin", label: "Admin", description: "Manages the team and sees everything" },
  { key: "org:manager", label: "Manager", description: "Sees stays, bookings and guest names" },
  { key: "org:member", label: "Member", description: "Sees stays and bookings, not guest names" },
];

export function roleLabel(role: string): string {
  return ROLE_OPTIONS.find((option) => option.key === role)?.label ?? "Member";
}

/** Only an admin invites people, changes roles and removes members (Clerk enforces it too). */
export function canManageTeam(role: string | null | undefined): boolean {
  return role === "org:admin";
}

/** Admins and managers edit stays, pause/resume and block dates; members stay read-only. */
export function canEditStays(role: string | null | undefined): boolean {
  return role === "org:admin" || role === "org:manager";
}

/** What a failed host call says. Never the server's own words, only these. */
export function hostErrorMessage(code: string): string {
  if (code === "forbidden") return "Your role can't see this. Ask an admin to change your role.";
  if (code === "network") return "Check your connection and try again.";
  return "We couldn't load this. Try again.";
}

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return words.length === 0 ? "?" : words.map((word) => word[0].toUpperCase()).join("");
}

/** "Dec 20 – 23" inside one month, "Dec 30 – Jan 2" across months. */
export function formatStayRange(checkIn: string, checkOut: string): string {
  const start = formatShortDate(checkIn);
  const end = formatShortDate(checkOut);
  const [startMonth] = start.split(" ");
  const [endMonth, endDay] = end.split(" ");
  return startMonth === endMonth && endDay ? `${start} – ${endDay}` : `${start} – ${end}`;
}

/** Whole amounts without decimals ("₹54,000"), anything else with two. */
export function formatHostAmount(amountMinor: number, currency: ChargeCurrency): string {
  const locale = currency === "INR" ? "en-IN" : "en-US";
  const fraction = amountMinor % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: fraction,
    maximumFractionDigits: fraction,
  }).format(amountMinor / 100);
}

export function bookingGuestLine(booking: { guestFirstName: string | null; guests: number; nights: number }): string {
  const who = booking.guestFirstName ?? "Guest name hidden";
  const guests = `${booking.guests} ${booking.guests === 1 ? "guest" : "guests"}`;
  const nights = `${booking.nights} ${booking.nights === 1 ? "night" : "nights"}`;
  return `${who} · ${guests} · ${nights}`;
}

/** A booking stays upcoming through its check-out day. Dates are `YYYY-MM-DD`, so a string compare is exact. */
export function isUpcomingBooking(booking: { checkOut: string }, todayIsoDate: string): boolean {
  return booking.checkOut >= todayIsoDate;
}
