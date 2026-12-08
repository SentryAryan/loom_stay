import { useAuth, useOrganizationList, useUser } from "@clerk/expo";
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
import { useThemeColors } from "@/theme";

const MIN_NAME = 2;
const MAX_NAME = 60;
const CREATE_FAILED = "We couldn't create your company. Check your connection and try again.";

const ADMIN_PERKS = [
  "See every stay and booking your company owns",
  "Invite managers and members, and set their roles",
  "Hand over the company before you close your account",
] as const;

// Become a host: one company name. The creator becomes the company's admin (Clerk's creator role).
export default function CreateCompany() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { getToken } = useAuth();
  const { user } = useUser();
  const { isLoaded, setActive } = useOrganizationList();
  const [name, setName] = useState("");
  const [hostName, setHostName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);

  const trimmed = name.trim();
  const trimmedHost = hostName.trim();
  // Left empty, the host name is the company name.
  const isValid =
    trimmed.length >= MIN_NAME && trimmed.length <= MAX_NAME && (trimmedHost === "" || (trimmedHost.length >= MIN_NAME && trimmedHost.length <= MAX_NAME));

  async function create() {
    if (!isLoaded || !isValid) return;
    setIsCreating(true);
    setError(null);
    try {
      // One request creates the company and its host profile. If an earlier attempt created the
      // company but not its host, the retry carries the company id and only adds the host: it never
      // creates a second company with the same name.
      const result = await hostClient.createCompany(() => getToken({ skipCache: true }), {
        companyName: trimmed,
        ...(trimmedHost ? { hostName: trimmedHost } : {}),
        ...(createdId ? { organizationId: createdId } : {}),
      });
      if (!result.ok) {
        if (result.organizationId) setCreatedId(result.organizationId);
        throw new Error(result.code);
      }
      setCreatedId(result.data.organizationId);
      // The server created the company, so refresh the user's memberships before opening it.
      await user?.reload();
      await setActive({ organization: result.data.organizationId });
      posthog?.capture("host_company_created");
      router.replace("/host");
    } catch {
      setError(CREATE_FAILED);
      setIsCreating(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} className="flex-1 bg-surface">
      <View className="flex-row items-center gap-3 px-4 pb-2" style={{ paddingTop: insets.top + 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))}
          className="h-12 w-12 items-center justify-center rounded-full bg-surface-container active:opacity-70"
        >
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
        <AppText variant="headlineMd" accessibilityRole="header">
          Become a host
        </AppText>
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-md px-4 pt-md"
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
      >
        <View className="gap-2 px-1">
          <AppText variant="displayLgMobile">Set up your host company</AppText>
          <AppText variant="bodyLg" className="text-on-surface-variant">
            Your company owns your stays and bookings. You become its admin, and you can invite your team afterwards.
          </AppText>
        </View>

        <TextField
          label="Company name"
          icon="business-outline"
          value={name}
          onChangeText={setName}
          maxLength={MAX_NAME}
          autoCapitalize="words"
          returnKeyType="done"
          onSubmitEditing={() => void create()}
          error={error}
        />
        <TextField
          label="Host name"
          icon="person-outline"
          value={hostName}
          onChangeText={setHostName}
          placeholder={trimmed || "Same as company name"}
          maxLength={MAX_NAME}
          autoCapitalize="words"
          returnKeyType="done"
          onSubmitEditing={() => void create()}
        />
        <AppText variant="bodySm" className="px-1 text-on-surface-variant">
          Guests see your host name, not your company name.
        </AppText>

        <View className="gap-3 rounded-2xl bg-tertiary-fixed p-4">
          <AppText variant="headlineSm" className="text-on-tertiary-fixed">
            What you can do as admin
          </AppText>
          {ADMIN_PERKS.map((perk) => (
            <View key={perk} className="flex-row gap-2.5">
              <Ionicons name="checkmark" size={20} color={colors.onTertiaryFixedVariant} />
              <AppText variant="bodyMd" className="flex-1 text-on-tertiary-fixed-variant">
                {perk}
              </AppText>
            </View>
          ))}
        </View>

        <Button title="Create company" size="lg" loading={isCreating} disabled={!isValid || !isLoaded} onPress={() => void create()} className="mt-2" />
        <AppText variant="bodySm" className="px-1 text-center text-on-surface-variant">
          Your company gets a host profile now, so you can add your first stay as soon as it is created.
        </AppText>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
