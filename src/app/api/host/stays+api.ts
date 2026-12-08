import { listOwnedStays } from "@/features/host/server/host-server";
import { enforceRateLimit, errorResponse, requireHostSession } from "@/features/stays/server/api-guard";

const REQUESTS_PER_MINUTE = 30;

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
