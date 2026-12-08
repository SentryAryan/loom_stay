import { listOwnedStays } from "@/features/host/server/host-server";
import { createStay } from "@/features/host/server/host-stay-server";
import { canEditStays, createStaySchema } from "@/features/host/server/host-stay-rules";
import { ApiError, enforceRateLimit, errorResponse, requireHostSession } from "@/features/stays/server/api-guard";

const REQUESTS_PER_MINUTE = 30;
const WRITES_PER_MINUTE = 10;

// GET -> the stays the caller's active organization owns. The organization comes only from the
// verified token; it takes org:stays:read.
export async function GET(request: Request): Promise<Response> {
  try {
    const { userId, orgId } = await requireHostSession(request, "org:stays:read");
    enforceRateLimit(userId, "host-stays", REQUESTS_PER_MINUTE);
    return Response.json({ stays: await listOwnedStays(orgId) });
  } catch (error) {
    return errorResponse(error);
  }
}

// POST { ...stay fields } -> creates a stay for the caller's company as a draft and publishes it when
// every check passes. Admins and managers only. `host`, `rating`, policies and copy are never accepted:
// the server sets them. The response is the stay and its status (live, or needs_changes with reasons).
export async function POST(request: Request): Promise<Response> {
  try {
    const { userId, orgId, role } = await requireHostSession(request, "org:stays:read");
    if (!canEditStays(role)) throw new ApiError(403, "forbidden");
    enforceRateLimit(userId, "host-stay-write", WRITES_PER_MINUTE);
    const body = createStaySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new ApiError(400, "invalid_request");
    return Response.json(await createStay(orgId, body.data), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
