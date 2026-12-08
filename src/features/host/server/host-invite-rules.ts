import { z } from "zod";

// Server only. Pure rules for inviting someone to a host company, kept free of Clerk so they can be unit tested.

/** Where the invitation email's button lands: the app's own accept screen (it must be on Clerk's redirect allowlist). */
export const INVITE_REDIRECT_URL = "https://loom-stay.expo.app/accept-invite";

// The organization id is never in the body: it comes from the verified Clerk token.
export const inviteRequestSchema = z
  .object({
    emailAddress: z.string().trim().toLowerCase().email().max(254),
    role: z.enum(["org:admin", "org:manager", "org:member"]),
  })
  .strict();

export type InviteRequest = z.infer<typeof inviteRequestSchema>;

/** Only an admin invites people (the same rule as the Team tab). */
export function canInvite(role: string): boolean {
  return role === "org:admin";
}

/** Clerk's own error codes for an address that is already invited or already in the company. */
export function inviteConflictCode(clerkErrorCode: string | undefined): "already_invited" | "already_member" | null {
  if (clerkErrorCode === "duplicate_record") return "already_invited";
  if (clerkErrorCode === "already_a_member_in_organization") return "already_member";
  return null;
}
