import { createClerkClient } from "@clerk/backend";

import { ApiError } from "@/features/stays/server/api-guard";

import { isRecentSession } from "./delete-account-rules";

// Server only. Deletes the signed-in guest's Clerk account. The id comes from the verified token.
// A password account must prove the password again; a Google-only account (no password) must have
// signed in within the last 10 minutes, so a stolen idle session cannot erase an account.
export async function deleteAccount(input: { userId: string; sessionId: string | null; password?: string }): Promise<void> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) throw new ApiError(503, "unavailable");
  const clerk = createClerkClient({ secretKey });

  const user = await clerk.users.getUser(input.userId).catch(() => null);
  if (!user) throw new ApiError(401, "unauthorized");

  if (user.passwordEnabled) {
    if (!input.password) throw new ApiError(403, "password_required");
    const check = await clerk.users.verifyPassword({ userId: input.userId, password: input.password }).catch(() => null);
    if (!check?.verified) throw new ApiError(403, "wrong_password");
  } else {
    const session = input.sessionId ? await clerk.sessions.getSession(input.sessionId).catch(() => null) : null;
    if (!session || !isRecentSession(session.createdAt)) throw new ApiError(403, "recent_sign_in_required");
  }

  await clerk.users.deleteUser(input.userId).catch(() => {
    throw new ApiError(502, "delete_failed");
  });
}
