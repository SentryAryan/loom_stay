import { addBlock, listBlocks, removeBlock } from "@/features/host/server/host-block-server";
import { canEditStays } from "@/features/host/server/host-stay-rules";
import { ApiError, enforceRateLimit, errorResponse, requireHostSession } from "@/features/stays/server/api-guard";

const READS_PER_MINUTE = 60;
const WRITES_PER_MINUTE = 20;

// GET -> the stay's blocked ranges that have not ended. Any member may read; a stay the company does not own answers 404.
export async function GET(request: Request, { id }: Record<string, string>): Promise<Response> {
  try {
    const { userId, orgId } = await requireHostSession(request, "org:stays:read");
    enforceRateLimit(userId, "host-block-read", READS_PER_MINUTE);
    return Response.json(await listBlocks(orgId, id));
  } catch (error) {
    return errorResponse(error);
  }
}

// POST { checkIn, checkOut } -> blocks those nights (check-out day stays free). Admins and managers only.
// Over a booking, a live hold or another block it answers 409 dates_unavailable with the ranges in the way.
export async function POST(request: Request, { id }: Record<string, string>): Promise<Response> {
  try {
    const { userId, orgId, role } = await requireHostSession(request, "org:stays:read");
    if (!canEditStays(role)) throw new ApiError(403, "forbidden");
    enforceRateLimit(userId, "host-block-write", WRITES_PER_MINUTE);
    const result = await addBlock(orgId, id, await request.json().catch(() => null));
    if (!result.ok) return Response.json({ error: "dates_unavailable", conflicts: result.conflicts }, { status: 409 });
    return Response.json({ block: result.block }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

// DELETE ?blockId=<uuid> -> removes one block. Admins and managers only. Unknown block answers 404.
export async function DELETE(request: Request, { id }: Record<string, string>): Promise<Response> {
  try {
    const { userId, orgId, role } = await requireHostSession(request, "org:stays:read");
    if (!canEditStays(role)) throw new ApiError(403, "forbidden");
    enforceRateLimit(userId, "host-block-write", WRITES_PER_MINUTE);
    await removeBlock(orgId, id, new URL(request.url).searchParams.get("blockId"));
    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
