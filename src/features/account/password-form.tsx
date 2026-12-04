import { useUser } from "@clerk/expo";
import { useState } from "react";
import { View } from "react-native";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { posthog } from "@/config/posthog";
import { authErrorMessage } from "@/features/auth/auth-errors";
import { PasswordField } from "@/features/auth/password-field";
import { validatePassword } from "@/features/auth/validation";

// Change password. Only shown for accounts that have one (a Google-only account has none).
export function PasswordForm() {
  const { user } = useUser();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  if (!user?.passwordEnabled) return null;

  const newError = showErrors ? validatePassword(next) : null;
  const currentError = showErrors && current === "" ? "Enter your current password." : null;

  async function handleSubmit() {
    if (!user) return;
    setShowErrors(true);
    if (current === "" || validatePassword(next)) return;
    setIsSaving(true);
    setMessage(null);
    try {
      await user.updatePassword({ currentPassword: current, newPassword: next, signOutOfOtherSessions: true });
      posthog?.capture("account_password_changed");
      setCurrent("");
      setNext("");
      setShowErrors(false);
      setMessage({ kind: "ok", text: "Password changed. Other devices were signed out." });
    } catch (error) {
      setMessage({ kind: "error", text: authErrorMessage(error, "We couldn't change your password. Check the current one and try again.") });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <View className="gap-md">
      <AppText variant="headlineMd" accessibilityRole="header">
        Change password
      </AppText>
      <PasswordField label="Current password" value={current} onChangeText={setCurrent} error={currentError} autoComplete="current-password" />
      <PasswordField label="New password" value={next} onChangeText={setNext} error={newError} autoComplete="new-password" />
      {message ? (
        <AppText variant="bodyMd" accessibilityLiveRegion="polite" className={message.kind === "ok" ? "text-on-surface-variant" : "text-error"}>
          {message.text}
        </AppText>
      ) : null}
      <Button title="Update password" variant="secondary" loading={isSaving} onPress={handleSubmit} />
    </View>
  );
}
