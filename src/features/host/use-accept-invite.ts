import { useAuth, useOrganizationList, useSignIn, useSignUp } from "@clerk/expo";
import { useEffect, useRef, useState } from "react";

import { authErrorMessage } from "@/features/auth/auth-errors";
import { finalizeSession } from "@/features/auth/finalize-session";

import type { InviteLink } from "./invite-link";

const FALLBACK = "We couldn't accept this invitation. It may have been revoked or already used.";
const USED = "This invitation has already been used. Sign in to continue.";
const UNSUPPORTED = "We couldn't finish setting up your account from this invitation. Try signing in.";

// wrong_account: signed in as someone the invitation was not sent to (Clerk allows one account per browser).
export type AcceptInviteState = "working" | "signed_in" | "wrong_account" | "failed";

// Opened from the invitation email. A signed-in guest has nothing to do with the ticket: Profile lists
// the invitations for their address. A signed-out guest is signed in (or signed up, if new) with the
// ticket, and Clerk accepts the invitation as part of that. Runs once per opening.
export function useAcceptInvite(link: InviteLink | null): { state: AcceptInviteState; message: string | null } {
  const { isLoaded, isSignedIn } = useAuth();
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const { userInvitations } = useOrganizationList({ userInvitations: { status: "pending" } });
  const started = useRef(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoaded || isSignedIn || started.current) return;
    started.current = true;
    if (!link || link.kind === "complete") return;
    void (async () => {
      if (link.kind === "sign_up") {
        const { error } = await signUp.ticket({ ticket: link.ticket });
        if (error) return setFailure(authErrorMessage(error, FALLBACK));
        if (signUp.status !== "complete") return setFailure(UNSUPPORTED);
        const message = await finalizeSession(signUp, FALLBACK);
        if (message) setFailure(message);
        return;
      }
      const { error } = await signIn.ticket({ ticket: link.ticket });
      if (error) return setFailure(authErrorMessage(error, FALLBACK));
      if (signIn.status !== "complete") return setFailure(UNSUPPORTED);
      const message = await finalizeSession(signIn, FALLBACK);
      if (message) setFailure(message);
    })();
  }, [isLoaded, isSignedIn, link, signIn, signUp]);

  if (isSignedIn) {
    // Nothing to accept from the link itself, or the invitation is waiting on Profile for this account.
    if (!link || link.kind === "complete" || (userInvitations?.data?.length ?? 0) > 0) return { state: "signed_in", message: null };
    return { state: userInvitations?.isLoading === false ? "wrong_account" : "working", message: null };
  }
  // A link with no usable ticket, or one already used, has nothing to try, so it fails without a request.
  if (isLoaded && !link) return { state: "failed", message: FALLBACK };
  if (isLoaded && link?.kind === "complete") return { state: "failed", message: USED };
  return failure ? { state: "failed", message: failure } : { state: "working", message: null };
}
