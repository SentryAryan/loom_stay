import { createClerkClient } from "@clerk/backend";

import { ApiError } from "./api-guard";
import { applySaved, METADATA_KEY, readSavedIds } from "./saved-stays-rules";

// Server only. Saved stay ids live in the guest's Clerk privateMetadata: the client can never read
// it directly, it goes away with the account, and the id comes only from the verified token.

function clerkClient() {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) throw new ApiError(503, "unavailable");
  return createClerkClient({ secretKey });
}

export async function getSavedIds(userId: string): Promise<string[]> {
  const user = await clerkClient()
    .users.getUser(userId)
    .catch(() => null);
  if (!user) throw new ApiError(502, "unavailable");
  return readSavedIds(user.privateMetadata?.[METADATA_KEY]);
}

export async function setSaved(userId: string, id: string, saved: boolean): Promise<string[]> {
  const current = await getSavedIds(userId);
  const next = applySaved(current, id, saved);
  if (!next) throw new ApiError(400, "limit_reached");
  await clerkClient()
    .users.updateUserMetadata(userId, { privateMetadata: { [METADATA_KEY]: next } })
    .catch(() => {
      throw new ApiError(502, "save_failed");
    });
  return next;
}
