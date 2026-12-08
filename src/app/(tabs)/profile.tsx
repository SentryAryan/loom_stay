import { Ionicons } from "@expo/vector-icons";
import { useClerk, useUser } from "@clerk/expo";
import { router } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { Logo } from "@/components/logo";
import { posthog } from "@/config/posthog";
import { MenuSection, type MenuItem } from "@/features/account/menu";
import { ProfileHeader } from "@/features/account/profile-header";
import { initialsFor, readLocation } from "@/features/account/profile-helpers";
import { PLACEHOLDER_BADGE, PLACEHOLDER_RATING } from "@/features/account/profile-placeholders";
import { StatsCard } from "@/features/account/stats-card";
import { HostingCard } from "@/features/host/hosting-card";
import { DisclosureCard } from "@/features/stay-details/disclosure-card";
import { useBookings } from "@/features/booking/use-bookings";
import { useFavorites } from "@/features/stays/favorites";
import { ThemeSwitcher } from "@/features/theme/theme-switcher";
import { useThemeColors } from "@/theme";

const COMING_SOON = "Coming soon";
const WEB_TAB_BAR_HEIGHT = 64;

export default function Profile() {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { user } = useUser();
  const { signOut } = useClerk();
  const { favorites } = useFavorites();
  const { status: tripsStatus, bookings } = useBookings();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isAppearanceOpen, setIsAppearanceOpen] = useState(false);
  const [isPolicyOpen, setIsPolicyOpen] = useState(false);
  const [soonKey, setSoonKey] = useState<string | null>(null);

  const email = user?.primaryEmailAddress?.emailAddress ?? null;
  const name = user?.fullName ?? email ?? "Guest";
  const photoUrl = user?.hasImage ? user.imageUrl : null;

  // Rows without a screen yet say so inline (Alert does not work on web).
  const soon = (key: string) => () => setSoonKey((current) => (current === key ? null : key));
  const noteFor = (key: string) => (soonKey === key ? COMING_SOON : null);

  const accountItems: MenuItem[] = [
    {
      key: "personal-info",
      label: "Personal info",
      icon: "person-outline",
      onPress: () => router.push("/account/personal-info"),
    },
    { key: "payments", label: "Payment methods", icon: "card-outline", onPress: soon("payments"), note: noteFor("payments") },
    { key: "trips", label: "Trips", icon: "briefcase-outline", onPress: () => router.navigate("/trips") },
  ];
  const preferenceItems: MenuItem[] = [
    {
      key: "notifications",
      label: "Notifications",
      icon: "notifications-outline",
      onPress: soon("notifications"),
      note: noteFor("notifications"),
    },
    { key: "help", label: "Help & support", icon: "help-circle-outline", onPress: soon("help"), note: noteFor("help") },
  ];

  async function handleSignOut() {
    posthog?.capture("account_signed_out");
    // Web reloads the page as soon as Clerk signs out, before the identity effect in the root
    // layout can reset PostHog, so reset here to give the next visitor a fresh anonymous id.
    posthog?.reset();
    setIsSigningOut(true);
    try {
      await signOut();
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <ScrollView
      className="flex-1 bg-surface"
      contentContainerClassName="gap-2.5 px-4 pb-8"
      // On web the tab bar is drawn over the top of the content, so leave room for it.
      contentContainerStyle={{ paddingTop: insets.top + 20 + (Platform.OS === "web" ? WEB_TAB_BAR_HEIGHT : 0) }}
      showsVerticalScrollIndicator={false}
    >
      <View className="min-h-13 flex-row items-center justify-between px-1">
        <Logo variant="wordmark" />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Appearance"
          accessibilityState={{ expanded: isAppearanceOpen }}
          onPress={() => setIsAppearanceOpen((open) => !open)}
          className="h-13 w-13 items-center justify-center rounded-full bg-surface-container active:opacity-70"
        >
          <Ionicons name="sunny-outline" size={22} color={colors.onSurface} />
        </Pressable>
      </View>

      {isAppearanceOpen ? (
        <View className="rounded-3xl bg-surface-container-low p-3">
          <ThemeSwitcher />
        </View>
      ) : null}

      <ProfileHeader
        name={name}
        initials={initialsFor(user?.firstName ?? null, user?.lastName ?? null, email)}
        photoUrl={photoUrl}
        location={readLocation(user?.unsafeMetadata)}
        badge={PLACEHOLDER_BADGE}
      />

      <StatsCard
        stats={[
          { label: "Trips", value: tripsStatus === "ready" ? String(bookings.length) : "–" },
          { label: "Saved", value: String(favorites.size) },
          { label: "Rating", value: PLACEHOLDER_RATING, showStar: true },
        ]}
      />

      <HostingCard />

      <MenuSection title="Account" items={accountItems} />
      <MenuSection title="Preferences" items={preferenceItems} />

      <DisclosureCard
        icon="document-text-outline"
        title="Free cancellation"
        subtitle="Full refund up to 7 days before check-in."
        isOpen={isPolicyOpen}
        onPress={() => setIsPolicyOpen((open) => !open)}
      >
        <AppText variant="bodyMd" className="text-on-tertiary-fixed">
          Each stay lists its own cancellation policy on its details page.
        </AppText>
      </DisclosureCard>

      {/* Signing out clears the session; the route guards then show onboarding. */}
      <Button title="Sign out" variant="secondary" loading={isSigningOut} onPress={handleSignOut} className="mt-2" />

      {/* TEMPORARY: remove with src/app/design-system.tsx once real screens exist. */}
      {__DEV__ ? (
        <Button title="View design system" variant="ghost" onPress={() => router.push("/design-system")} />
      ) : null}
    </ScrollView>
  );
}
