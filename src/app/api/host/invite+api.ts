import { canInvite, inviteRequestSchema } from "@/features/host/server/host-invite-rules";
import { sendInvitation } from "@/features/host/server/host-invite-server";
import { ApiError, enforceRateLimit, errorResponse, requireHostSession } from "@/features/stays/server/api-guard";

const INVITES_PER_MINUTE = 10;

// POST { emailAddress, role } -> sends a host invitation whose email button opens /accept-invite.
// The organization and the inviter come only from the verified token; only an admin may invite.
export async function POST(request: Request): Promise<Response> {
  try {
    const { userId, orgId, role } = await requireHostSession(request, "org:stays:read");
    if (!canInvite(role)) throw new ApiError(403, "forbidden");
    enforceRateLimit(userId, "host-invite", INVITES_PER_MINUTE);

    const body = inviteRequestSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) throw new ApiError(400, "invalid_request");

    await sendInvitation({ orgId, inviterUserId: userId, ...body.data });
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
