import { useOrganizationList } from "@clerk/expo";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

import { CompanyAvatar } from "./host-header";
import { RoleChip } from "./member-row";

// Profile's "Hosting" section: one card per company the guest belongs to (opens the dashboard for
// that company), or "Become a host" when there is none. Hidden until Clerk has answered.
export function HostingCard() {
  const colors = useThemeColors();
  const { isLoaded, setActive, userMemberships } = useOrganizationList({ userMemberships: { infinite: true } });

  if (!isLoaded || userMemberships.isLoading) return null;
  const memberships = userMemberships.data ?? [];

  // The dashboard opens only once the company is active; if activating fails, the guest stays on Profile.
  async function open(companyId: string) {
    try {
      await setActive?.({ organization: companyId });
    } catch {
      return;
    }
    router.push("/host");
  }

  return (
    <View className="gap-2">
      <AppText variant="headlineMd" className="px-1" accessibilityRole="header">
        Hosting
      </AppText>
      {memberships.map((membership) => (
        <Pressable
          key={membership.id}
          accessibilityRole="button"
          accessibilityLabel={`${membership.organization.name}. Host dashboard`}
          onPress={() => void open(membership.organization.id)}
          className="min-h-17 flex-row items-center gap-3.5 rounded-2xl bg-tertiary-fixed px-4 py-3.5 active:opacity-80"
        >
          <CompanyAvatar name={membership.organization.name} size="lg" />
          <View className="flex-1 gap-1">
            <AppText variant="headlineMd" className="text-on-tertiary-fixed" numberOfLines={1}>
              {membership.organization.name}
            </AppText>
            <View className="flex-row items-center gap-2">
              <RoleChip role={membership.role} />
              <AppText variant="bodySm" className="text-on-tertiary-fixed-variant">
                Host dashboard
              </AppText>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={22} color={colors.onTertiaryFixed} />
        </Pressable>
      ))}
      {memberships.length === 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Become a host. Create a company and invite your team."
          onPress={() => router.push("/host/create")}
          className="min-h-17 flex-row items-center gap-3.5 rounded-2xl bg-tertiary-fixed px-4 py-3.5 active:opacity-80"
        >
          <View className="h-12 w-12 items-center justify-center rounded-lg bg-tertiary-fixed-low">
            <Ionicons name="business-outline" size={24} color={colors.onTertiaryFixedVariant} />
          </View>
          <View className="flex-1 gap-0.5">
            <AppText variant="headlineMd" className="text-on-tertiary-fixed">
              Become a host
            </AppText>
            <AppText variant="bodyMd" className="text-on-tertiary-fixed-variant">
              Create a company and invite your team.
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={22} color={colors.onTertiaryFixed} />
        </Pressable>
      ) : null}
    </View>
  );
}
