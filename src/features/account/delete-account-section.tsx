import { useAuth, useClerk, useUser } from "@clerk/expo";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import { posthog } from "@/config/posthog";
import { PasswordField } from "@/features/auth/password-field";

import { clearDeleteResume, isDeleteResumePending, markDeleteResume } from "./resume-delete";
import { requestAccountDeletion, type DeleteResult } from "./delete-account-client";
import { DELETE_CONFIRM_WORD, isDeleteConfirmed } from "./profile-helpers";

const MESSAGES: Record<Exclude<DeleteResult, "deleted">, string> = {
  password_required: "Enter your password to delete your account.",
  wrong_password: "That password is not right. Try again.",
  recent_sign_in_required: "For your safety, confirm it is you by signing in with Google again, then delete your account.",
  upcoming_bookings: "You have a stay coming up. You can delete your account after it ends.",
  owns_organization:
    "You are the only admin of a host company that still has a team or stays with bookings ahead. Make someone else an admin, or wait until those bookings end, then delete your account.",
  rate_limited: "Too many attempts. Wait a while and try again.",
  failed: "We could not delete your account. Nothing was changed. Try again.",
};

// Danger zone: typed confirmation (and the password, when the account has one), then the server
// deletes the account. Signing out afterwards clears the local session.
export function DeleteAccountSection() {
  const { user } = useUser();
  const { getToken } = useAuth();
  const { signOut } = useClerk();
  const [isOpen, setIsOpen] = useState(() => isDeleteResumePending());
  const [typed, setTyped] = useState("");
  const [password, setPassword] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Google accounts prove themselves with a recent sign-in instead (checked on the server).
  const needsPassword = !!user?.passwordEnabled && (user.externalAccounts?.length ?? 0) === 0;
  const canSubmit = isDeleteConfirmed(typed) && (!needsPassword || password !== "");

  // Arrived here again after the fresh sign-in: the section is already open.
  useEffect(() => {
    clearDeleteResume();
  }, []);

  function close() {
    setIsOpen(false);
    setTyped("");
    setPassword("");
    setError(null);
  }

  // Clerk allows one session at a time, so a fresh sign-in means signing out first. The flag brings
  // the guest back to this section afterwards; the Google button is on the screen they land on.
  async function handleSignInAgain() {
    markDeleteResume();
    posthog?.capture("account_delete_resign_in_started");
    posthog?.reset();
    await signOut().catch(() => undefined);
  }

  async function handleDelete() {
    if (!canSubmit) return;
    setIsDeleting(true);
    setError(null);
    posthog?.capture("account_delete_started");
    const result = await requestAccountDeletion(() => getToken(), needsPassword ? password : undefined);
    if (result !== "deleted") {
      setError(MESSAGES[result]);
      setIsDeleting(false);
      return;
    }
    posthog?.capture("account_deleted");
    // Web reloads right after sign out, so reset analytics first (same as the Sign out button).
    posthog?.reset();
    await signOut().catch(() => undefined);
  }

  return (
    <View className="gap-md rounded-3xl border border-error p-md">
      <AppText variant="headlineMd" className="text-error" accessibilityRole="header">
        Delete account
      </AppText>
      <AppText variant="bodyMd" className="text-on-surface-variant">
        This permanently deletes your Loom Stay account, profile and sign-in. It cannot be undone.
      </AppText>
      {isOpen ? (
        <View className="gap-md">
          <TextField
            label={`Type ${DELETE_CONFIRM_WORD} to confirm`}
            icon="warning-outline"
            value={typed}
            onChangeText={setTyped}
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!isDeleting}
          />
          {needsPassword ? (
            <PasswordField value={password} onChangeText={setPassword} autoComplete="current-password" editable={!isDeleting} />
          ) : null}
          {error ? (
            <AppText variant="bodyMd" accessibilityLiveRegion="polite" className="text-error">
              {error}
            </AppText>
          ) : null}
          {error === MESSAGES.recent_sign_in_required ? (
            <Button title="Sign in again with Google" variant="primary" onPress={handleSignInAgain} />
          ) : null}
          <Button title="Delete my account" variant="secondary" loading={isDeleting} disabled={!canSubmit} onPress={handleDelete} />
          <Button title="Cancel" variant="ghost" disabled={isDeleting} onPress={close} />
        </View>
      ) : (
        <Button title="Delete account…" variant="secondary" onPress={() => setIsOpen(true)} />
      )}
    </View>
  );
}
