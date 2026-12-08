// What Clerk puts on the invitation email's link: `__clerk_ticket` (the invitation) and `__clerk_status`
// (sign_in for someone who already has an account, sign_up for someone new, complete when it was
// already used). Kept free of React so it can be unit tested.

export type InviteLinkKind = "sign_in" | "sign_up" | "complete";

export interface InviteLink {
  ticket: string;
  kind: InviteLinkKind;
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** The invitation on the link, or null when the link has no usable ticket. */
export function readInviteLink(params: Record<string, string | string[] | undefined>): InviteLink | null {
  const ticket = first(params.__clerk_ticket)?.trim();
  if (!ticket || ticket.length > 4096) return null;
  const status = first(params.__clerk_status);
  const kind: InviteLinkKind = status === "sign_up" || status === "complete" ? status : "sign_in";
  return { ticket, kind };
}
