import { ApiError, enforceRateLimit, errorResponse, requireSignedIn } from "@/features/stays/server/api-guard";
import { savedStayPatchSchema } from "@/features/stays/server/saved-stays-rules";
import { getSavedIds, setSaved } from "@/features/stays/server/saved-stays-server";

const READS_PER_MINUTE = 30;
const WRITES_PER_MINUTE = 60;

// GET -> { ids }. PATCH { id, saved } -> { ids }. The Clerk session is checked first and the
// list read or changed is always the token's own.
export async function GET(request: Request): Promise<Response> {
  try {
    const userId = await requireSignedIn(request);
    enforceRateLimit(userId, "saved-stays-read", READS_PER_MINUTE);
    return Response.json({ ids: await getSavedIds(userId) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request): Promise<Response> {
  try {
    const userId = await requireSignedIn(request);
    enforceRateLimit(userId, "saved-stays-write", WRITES_PER_MINUTE);
    const body = savedStayPatchSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new ApiError(400, "bad_request");
    return Response.json({ ids: await setSaved(userId, body.data.id, body.data.saved) });
  } catch (error) {
    return errorResponse(error);
  }
}
