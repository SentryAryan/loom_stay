import { useOrganizationList } from "@clerk/expo";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { posthog } from "@/config/posthog";
import { useThemeColors } from "@/theme";

import { CompanyAvatar } from "./host-header";
import { RoleChip } from "./member-row";

// The slice of Clerk's invitation resource this card uses.
interface PendingInvitation {
  id: string;
  role: string;
  publicOrganizationData: { id: string; name: string };
  accept: () => Promise<{ role: string; publicOrganizationData: { id: string } }>;
}

const ACCEPT_FAILED = "We couldn't accept that invitation. Try again.";

// Profile's "Hosting" section: pending invitations to accept, then one card per company the guest
// belongs to (opens the dashboard for that company), or "Become a host" when there is none. Hidden
// until Clerk has answered.
export function HostingCard() {
  const colors = useThemeColors();
  const { isLoaded, setActive, userMemberships, userInvitations } = useOrganizationList({
    userMemberships: { infinite: true },
    userInvitations: { infinite: true, status: "pending" },
  });
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  if (!isLoaded || userMemberships.isLoading) return null;
  const memberships = userMemberships.data ?? [];
  const invitations: PendingInvitation[] = userInvitations?.data ?? [];

  // The dashboard opens only once the company is active; if activating fails, the guest stays on Profile.
  async function open(companyId: string) {
    try {
      await setActive?.({ organization: companyId });
    } catch {
      return;
    }
    router.push("/host");
  }

  // Clerk lists the invitations sent to the guest's verified address, so accepting here needs no email
  // link. The link only works for a signed-out guest; this works while signed in.
  async function accept(invitation: PendingInvitation) {
    setAcceptingId(invitation.id);
    setAcceptError(null);
    try {
      const accepted = await invitation.accept();
      posthog?.capture("host_invite_accepted", { role: accepted.role });
      await Promise.all([userMemberships.revalidate?.(), userInvitations?.revalidate?.()]);
      await open(accepted.publicOrganizationData.id);
    } catch {
      setAcceptError(ACCEPT_FAILED);
    } finally {
      setAcceptingId(null);
    }
  }

  return (
    <View className="gap-2">
      {invitations.length > 0 ? (
        <View className="gap-2 pb-2">
          <AppText variant="headlineMd" className="px-1" accessibilityRole="header">
            Invitations
          </AppText>
          {invitations.map((invitation) => (
            <View key={invitation.id} className="gap-3 rounded-2xl bg-surface-container px-4 py-3.5">
              <View className="flex-row items-center gap-3.5">
                <CompanyAvatar name={invitation.publicOrganizationData.name} size="lg" />
                <View className="flex-1 gap-1">
                  <AppText variant="headlineMd" numberOfLines={1}>
                    {invitation.publicOrganizationData.name}
                  </AppText>
                  <View className="flex-row items-center gap-2">
                    <RoleChip role={invitation.role} />
                    <AppText variant="bodySm" className="text-on-surface-variant">
                      invited you to join
                    </AppText>
                  </View>
                </View>
              </View>
              <Button
                title="Accept invitation"
                size="sm"
                loading={acceptingId === invitation.id}
                disabled={acceptingId !== null}
                onPress={() => void accept(invitation)}
              />
            </View>
          ))}
          {acceptError ? (
            <AppText variant="bodySm" accessibilityLiveRegion="polite" className="px-1 text-error">
              {acceptError}
            </AppText>
          ) : null}
        </View>
      ) : null}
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
