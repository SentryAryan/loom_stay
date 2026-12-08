import { createClerkClient } from "@clerk/backend";

import { ApiError } from "@/features/stays/server/api-guard";

import { INVITE_REDIRECT_URL, inviteConflictCode, type InviteRequest } from "./host-invite-rules";

// Server only. Sends the invitation through Clerk's Backend API, because only there can the email's
// button be pointed at the app's accept screen. The organization and the inviter come from the token.
export async function sendInvitation(input: { orgId: string; inviterUserId: string } & InviteRequest): Promise<void> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) throw new ApiError(503, "unavailable");
  const clerk = createClerkClient({ secretKey });

  await clerk.organizations
    .createOrganizationInvitation({
      organizationId: input.orgId,
      inviterUserId: input.inviterUserId,
      emailAddress: input.emailAddress,
      role: input.role,
      redirectUrl: INVITE_REDIRECT_URL,
    })
    .catch((error: unknown) => {
      const code = (error as { errors?: { code?: string }[] } | null)?.errors?.[0]?.code;
      const conflict = inviteConflictCode(code);
      if (conflict) throw new ApiError(409, conflict);
      throw new ApiError(502, "invite_failed");
    });
}
