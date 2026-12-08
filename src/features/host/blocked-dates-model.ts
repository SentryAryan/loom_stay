import { formatShortDate } from "../booking/calendar-model";
import { listNights } from "../booking/rules";
import type { BlockConflict, HostBlock } from "./types";

// Pure helpers for the blocked-dates screen: which nights are taken, the conflict sentence, and the
// selection summary. Kept free of React so it can be unit tested.

/** Every night a booking or block covers (check-out day stays free, like a booking). */
export function nightSet(ranges: readonly { checkIn: string; checkOut: string }[]): Set<string> {
  return new Set(ranges.flatMap((range) => listNights(range.checkIn, range.checkOut)));
}

export function nightsCount(selection: { checkIn: string | null; checkOut: string | null }): number {
  if (!selection.checkIn || !selection.checkOut) return 0;
  return listNights(selection.checkIn, selection.checkOut).length;
}

/** "Dec 29 – Dec 31": both ends shown in full, unlike the booking rows' short form. */
export function formatBlockRange(checkIn: string, checkOut: string): string {
  return `${formatShortDate(checkIn)} – ${formatShortDate(checkOut)}`;
}

/** "3 nights" / "1 night". */
export function nightsLabel(nights: number): string {
  return `${nights} ${nights === 1 ? "night" : "nights"}`;
}

const KIND_NOUN: Record<BlockConflict["kind"], string> = {
  booking: "a booking",
  hold: "a live hold",
  block: "another block",
};

/** The conflict banner's sentence for the first range in the way (the design shows one range). */
export function conflictMessage(conflicts: readonly BlockConflict[]): string {
  if (conflicts.length === 0) return "Those nights are already taken. Choose other nights.";
  const first = conflicts[0];
  const range = formatBlockRange(first.checkIn, first.checkOut);
  return `${range} has ${KIND_NOUN[first.kind]}. Choose other nights, or leave that range out.`;
}

/** A block request's conflict answer, as the button uses it. */
export interface BlockSubmitError {
  kind: "conflict" | "other";
  message: string;
}

export function describeBlockSubmit(code: string, conflicts?: readonly BlockConflict[]): BlockSubmitError {
  if (code === "dates_unavailable") {
    return { kind: "conflict", message: conflictMessage(conflicts ?? []) };
  }
  const messages: Record<string, string> = {
    invalid_dates: "Pick a check-in and a later check-out.",
    in_the_past: "Blocks can start today at the earliest.",
    too_long: "Blocks can be at most 366 nights.",
    too_far_ahead: "Blocks can reach at most two years ahead.",
    network: "Check your connection and try again.",
    forbidden: "Your role can't change blocked dates.",
  };
  return { kind: "other", message: messages[code] ?? "We couldn't block those nights. Try again." };
}

/** The upcoming bookings for one stay, as ranges. The screen already has the bookings list. */
export function blocksForStay(
  bookings: readonly { propertyId: string; checkIn: string; checkOut: string }[],
  stayId: string,
): { checkIn: string; checkOut: string }[] {
  return bookings.filter((b) => b.propertyId === stayId).map((b) => ({ checkIn: b.checkIn, checkOut: b.checkOut }));
}

/** The night the block starts on, for the summary card, or null when the selection is incomplete. */
export function selectionSummary(selection: { checkIn: string | null; checkOut: string | null }): { range: string; nights: number } | null {
  const nights = nightsCount(selection);
  if (nights === 0 || !selection.checkIn || !selection.checkOut) return null;
  return { range: formatBlockRange(selection.checkIn, selection.checkOut), nights };
}

export type { HostBlock };
