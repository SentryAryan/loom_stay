import { z } from "zod";

// Server only. Rules for deleting an account; kept free of Clerk so they can be unit tested.

export const RECENT_SESSION_MS = 10 * 60 * 1000;

// The user id is never in the body: it comes from the verified Clerk token.
export const deleteRequestSchema = z
  .object({ confirm: z.literal("DELETE"), password: z.string().min(1).max(256).optional() })
  .strict();

/** A session counts as a recent sign-in when it started within the last 10 minutes. */
export function isRecentSession(createdAtMs: number, nowMs: number = Date.now()): boolean {
  return nowMs - createdAtMs <= RECENT_SESSION_MS;
}
