import { z } from "zod";

// Server only. Rules for the saved-stays list; kept free of Clerk so they can be unit tested.

export const MAX_SAVED_STAYS = 200;
export const METADATA_KEY = "savedStayIds";

// The user id is never in the body: it comes from the verified Clerk token.
export const savedStayPatchSchema = z
  .object({ id: z.string().min(1).max(80), saved: z.boolean() })
  .strict();

/** Reads the stored value defensively: anything that is not a list of short strings is dropped. */
export function readSavedIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value.filter((item): item is string => typeof item === "string" && item.length > 0 && item.length <= 80);
  return [...new Set(ids)].slice(0, MAX_SAVED_STAYS);
}

/** Returns a new list with the stay added (newest last) or removed. Returns null when the cap is hit. */
export function applySaved(current: readonly string[], id: string, saved: boolean): string[] | null {
  const without = current.filter((item) => item !== id);
  if (!saved) return without;
  if (without.length >= MAX_SAVED_STAYS) return null;
  return [...without, id];
}
