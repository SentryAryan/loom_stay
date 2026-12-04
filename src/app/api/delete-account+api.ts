import { deleteAccount } from "@/features/account/server/delete-account-server";
import { deleteRequestSchema } from "@/features/account/server/delete-account-rules";
import { ApiError, enforceRateLimit, errorResponse, requireSession } from "@/features/stays/server/api-guard";

const ATTEMPTS_PER_HOUR = 5;

// POST { confirm: "DELETE", password? } -> 200 { deleted: true }. The Clerk session is checked first;
// the user deleted is always the token's own, never one named in the body.
export async function POST(request: Request): Promise<Response> {
  try {
    const { userId, sessionId } = await requireSession(request);
    enforceRateLimit(userId, "delete-account", ATTEMPTS_PER_HOUR, 60 * 60_000);
    const body = deleteRequestSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new ApiError(400, "bad_request");
    await deleteAccount({ userId, sessionId, password: body.data.password });
    return Response.json({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
