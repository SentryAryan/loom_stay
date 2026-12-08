import { useAuth, useOrganization } from "@clerk/expo";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import { posthog } from "@/config/posthog";
import { hostClient } from "@/features/host/host-client";
import { canManageTeam, ROLE_OPTIONS, type HostRole } from "@/features/host/host-format";
import { SheetHeader } from "@/features/stays/sheet-header";
import { useThemeColors } from "@/theme";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVITE_FAILED = "We couldn't send that invitation. Check the address and try again.";
const INVITE_MESSAGES: Record<string, string> = {
  already_invited: "That address already has a pending invitation. Revoke it first to send a new one.",
  already_member: "That person is already on your team.",
};

// Invite sheet: an email and one role. Clerk sends the invitation and checks that the caller is an admin.
export default function Invite() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { getToken } = useAuth();
  const { organization, membership, invitations } = useOrganization({ invitations: { status: ["pending"] } });
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<HostRole>("org:manager");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = email.trim();
  const isValid = EMAIL_PATTERN.test(trimmed);

  async function send() {
    if (!organization || !isValid) return;
    setIsSending(true);
    setError(null);
    const result = await hostClient.invite(() => getToken({ skipCache: true }), { emailAddress: trimmed, role });
    setIsSending(false);
    if (!result.ok) {
      setError(INVITE_MESSAGES[result.code] ?? INVITE_FAILED);
      return;
    }
    posthog?.capture("host_invite_sent", { role });
    await invitations?.revalidate?.().catch(() => undefined);
    router.back();
  }

  if (organization && !canManageTeam(membership?.role)) {
    return (
      <View className="flex-1 bg-surface">
        <SheetHeader title="Invite a member" />
        <AppText variant="bodyLg" className="px-lg pt-md text-on-surface-variant">
          Only an admin can invite people.
        </AppText>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} className="flex-1 bg-surface">
      <SheetHeader title={`Invite to ${organization?.name ?? "your company"}`} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-md px-lg pt-sm"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 12) + 8 }}
      >
        <TextField
          label="Email address"
          icon="mail-outline"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          returnKeyType="done"
          error={error}
        />
        <AppText variant="labelMd" className="px-1">
          Role
        </AppText>
        <View className="gap-2.5" accessibilityRole="radiogroup">
          {ROLE_OPTIONS.map((option) => {
            const isSelected = option.key === role;
            return (
              <Pressable
                key={option.key}
                accessibilityRole="radio"
                accessibilityLabel={`${option.label}. ${option.description}`}
                accessibilityState={{ selected: isSelected }}
                onPress={() => setRole(option.key)}
                className={`min-h-13 flex-row items-center gap-3.5 rounded-2xl bg-surface-container-lowest px-4 py-3 ${isSelected ? "border-2 border-on-surface" : "border border-outline"}`}
              >
                <View className="flex-1 gap-0.5">
                  <AppText variant="headlineMd">{option.label}</AppText>
                  <AppText variant="bodySm" className="text-on-surface-variant">
                    {option.description}
                  </AppText>
                </View>
                <View
                  className={`h-5.5 w-5.5 items-center justify-center rounded-full border-2 ${isSelected ? "border-on-surface bg-on-surface" : "border-outline"}`}
                >
                  {isSelected ? <Ionicons name="checkmark" size={14} color={colors.surface} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        <Button title="Send invitation" size="lg" loading={isSending} disabled={!isValid || !organization} onPress={() => void send()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
