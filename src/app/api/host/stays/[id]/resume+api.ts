import { canEditStays } from "@/features/host/server/host-stay-rules";
import { resumeStay } from "@/features/host/server/host-stay-server";
import { ApiError, enforceRateLimit, errorResponse, requireHostSession } from "@/features/stays/server/api-guard";

const WRITES_PER_MINUTE = 10;

// POST -> resume an owned stay. Admins and managers only; a stay the company does not own answers 404.
export async function POST(request: Request, { id }: Record<string, string>): Promise<Response> {
  try {
    const { userId, orgId, role } = await requireHostSession(request, "org:stays:read");
    if (!canEditStays(role)) throw new ApiError(403, "forbidden");
    enforceRateLimit(userId, "host-stay-write", WRITES_PER_MINUTE);
    return Response.json(await resumeStay(orgId, id));
  } catch (error) {
    return errorResponse(error);
  }
}
