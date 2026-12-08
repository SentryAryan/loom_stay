import { z } from "zod";

import { nightsBetween, parseIsoDate } from "../../booking/rules";

// Pure rules for host date blocks. Dates are plain "YYYY-MM-DD" strings; a block covers
// [checkIn, checkOut), so the check-out day stays free, like a booking.

export const MAX_BLOCK_NIGHTS = 366;
/** How far ahead a block may reach, counted from today. */
export const MAX_BLOCK_AHEAD_DAYS = 730;

const isoDate = z.string().refine((value) => parseIsoDate(value) !== null, "invalid_date");

export const blockRequestSchema = z.object({ checkIn: isoDate, checkOut: isoDate }).strict();
export const blockIdSchema = z.uuid();

export type BlockRequest = z.infer<typeof blockRequestSchema>;

export type BlockRuleCode = "invalid_dates" | "in_the_past" | "too_long" | "too_far_ahead";

/** `today` is `YYYY-MM-DD` in the host's day. A block may start today, never earlier. Null when the range is fine. */
export function checkBlockRange(range: BlockRequest, today: string): BlockRuleCode | null {
  const from = parseIsoDate(range.checkIn);
  const to = parseIsoDate(range.checkOut);
  const now = parseIsoDate(today);
  if (from === null || to === null || now === null || to <= from) return "invalid_dates";
  if (from < now) return "in_the_past";
  if (nightsBetween(range.checkIn, range.checkOut) > MAX_BLOCK_NIGHTS) return "too_long";
  if (to - now > MAX_BLOCK_AHEAD_DAYS) return "too_far_ahead";
  return null;
}
