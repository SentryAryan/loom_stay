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

/**
 * An admin who is the only admin left in a host company cannot delete their account while the company
 * still has a team (someone must take over first) or while any of its stays has a booking ahead.
 * `otherMemberRoles` are the roles of every other member of that company.
 */
export function organizationBlocksDeletion(input: { otherMemberRoles: readonly string[]; hasUpcomingBookings: boolean }): boolean {
  if (input.otherMemberRoles.includes("org:admin")) return false;
  return input.otherMemberRoles.length > 0 || input.hasUpcomingBookings;
}

export type DeleteProof = "password" | "recent_session" | "password_required";

/**
 * How a guest proves it is really them before the account goes. A password is checked whenever one
 * is sent. With none, an account that signed in through a provider such as Google (or has no
 * password at all) may use a sign-in from the last 10 minutes instead; only a plain email and
 * password account has to type its password.
 */
export function chooseDeleteProof(input: { passwordEnabled: boolean; hasExternalAccount: boolean; password?: string }): DeleteProof {
  if (input.passwordEnabled && input.password) return "password";
  if (!input.passwordEnabled || input.hasExternalAccount) return "recent_session";
  return "password_required";
}
