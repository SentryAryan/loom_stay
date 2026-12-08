import { canEditStays, updateStaySchema } from "@/features/host/server/host-stay-rules";
import { getStay, updateStay } from "@/features/host/server/host-stay-server";
import { ApiError, enforceRateLimit, errorResponse, requireHostSession } from "@/features/stays/server/api-guard";

const READS_PER_MINUTE = 60;
const WRITES_PER_MINUTE = 10;

// GET -> the stay and its status (live, publishing, needs_changes with reasons, paused). The app polls
// this while a save is publishing. Any member may read; a stay the company does not own answers 404.
export async function GET(request: Request, { id }: Record<string, string>): Promise<Response> {
  try {
    const { userId, orgId } = await requireHostSession(request, "org:stays:read");
    enforceRateLimit(userId, "host-stay-read", READS_PER_MINUTE);
    return Response.json(await getStay(orgId, id));
  } catch (error) {
    return errorResponse(error);
  }
}

// PATCH { some stay fields } -> edits an owned stay and publishes it again when every check passes.
// Admins and managers only. Anything outside the allow-list is a 400.
export async function PATCH(request: Request, { id }: Record<string, string>): Promise<Response> {
  try {
    const { userId, orgId, role } = await requireHostSession(request, "org:stays:read");
    if (!canEditStays(role)) throw new ApiError(403, "forbidden");
    enforceRateLimit(userId, "host-stay-write", WRITES_PER_MINUTE);
    const body = updateStaySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new ApiError(400, "invalid_request");
    return Response.json(await updateStay(orgId, id, body.data));
  } catch (error) {
    return errorResponse(error);
  }
}
