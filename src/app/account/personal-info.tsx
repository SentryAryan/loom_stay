import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/app-text";
import { DeleteAccountSection } from "@/features/account/delete-account-section";
import { PasswordForm } from "@/features/account/password-form";
import { ProfileForm } from "@/features/account/profile-form";
import { SessionsSection } from "@/features/account/sessions-section";
import { useThemeColors } from "@/theme";

// Personal info: profile, password, sessions and account deletion in one scrolling page.
export default function PersonalInfo() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} className="flex-1 bg-surface">
      <View className="flex-row items-center gap-3 px-4 pb-2" style={{ paddingTop: insets.top + 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))}
          className="h-11 w-11 items-center justify-center rounded-full bg-surface-container active:opacity-70"
        >
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
        <AppText variant="headlineXl" accessibilityRole="header">
          Personal info
        </AppText>
      </View>
      <ScrollView
        contentContainerClassName="gap-xl px-4 pt-md"
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        keyboardShouldPersistTaps="handled"
      >
        <ProfileForm />
        <PasswordForm />
        <SessionsSection />
        <DeleteAccountSection />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
