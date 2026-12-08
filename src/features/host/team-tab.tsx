import { useOrganization, useUser } from "@clerk/expo";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Fragment, useState } from "react";
import { View } from "react-native";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { posthog } from "@/config/posthog";
import { useThemeColors } from "@/theme";

import { canManageTeam, type HostRole } from "./host-format";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "./host-states";
import { MemberRow, RoleChip } from "./member-row";

const PAGE_SIZE = 50;
const CHANGE_FAILED = "That didn't work. Check your connection and try again.";

// Team: members with their roles, pending invitations, and (for an admin) invite, change role and
// remove. Clerk checks the caller's permission on every one of these calls as well.
export function TeamTab() {
  const colors = useThemeColors();
  const { user } = useUser();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const { isLoaded, membership, memberships, invitations } = useOrganization({
    memberships: { infinite: true, pageSize: PAGE_SIZE, keepPreviousData: true },
    invitations: { infinite: true, pageSize: PAGE_SIZE, status: ["pending"], keepPreviousData: true },
  });
  const isAdmin = canManageTeam(membership?.role);

  async function run(id: string, work: () => Promise<unknown>, onDone: () => void) {
    setBusyId(id);
    setMessage(null);
    try {
      await work();
      onDone();
    } catch {
      setMessage(CHANGE_FAILED);
    } finally {
      setBusyId(null);
    }
  }

  if (isLoaded && memberships?.isError) return <ErrorBlock code="unexpected" onRetry={() => void memberships.revalidate()} />;
  if (!isLoaded || !memberships) return <LoadingBlock label="Loading your team" />;

  const members = memberships.data ?? [];
  const pending = isAdmin ? (invitations?.data ?? []) : [];

  return (
    <View className="gap-3">
      <AppText variant="headlineMd" className="px-1" accessibilityRole="header">
        Members · {memberships.count ?? members.length}
      </AppText>
      {members.length === 0 ? (
        <EmptyBlock title="No members yet" body="Invite your team to help run your stays." />
      ) : (
        <View className="overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest">
          {members.map((member, index) => {
            const name = [member.publicUserData?.firstName, member.publicUserData?.lastName].filter(Boolean).join(" ");
            const identifier = member.publicUserData?.identifier ?? "";
            return (
              <Fragment key={member.id}>
                {index > 0 ? <View className="mx-4 h-px bg-outline-variant" /> : null}
                <MemberRow
                  name={name || identifier || "Member"}
                  identifier={identifier}
                  role={member.role}
                  isYou={member.publicUserData?.userId === user?.id}
                  canEdit={isAdmin}
                  isBusy={busyId === member.id}
                  onChangeRole={(role: HostRole) =>
                    void run(member.id, () => member.update({ role }), () => {
                      posthog?.capture("host_role_changed", { role });
                      void memberships.revalidate?.();
                    })
                  }
                  onRemove={() =>
                    void run(member.id, () => member.destroy(), () => {
                      posthog?.capture("host_member_removed");
                      void memberships.revalidate?.();
                    })
                  }
                />
              </Fragment>
            );
          })}
        </View>
      )}

      {memberships.hasNextPage ? (
        <Button title="Show more members" variant="secondary" size="sm" loading={memberships.isFetching} onPress={() => memberships.fetchNext()} />
      ) : null}

      {message ? (
        <AppText variant="bodyMd" className="px-1 text-error" accessibilityLiveRegion="polite">
          {message}
        </AppText>
      ) : null}

      {isAdmin ? (
        <Button
          title="Invite a member"
          size="lg"
          leading={<Ionicons name="add" size={20} color={colors.onPrimaryContainer} />}
          onPress={() => router.push("/host/invite")}
        />
      ) : (
        <AppText variant="bodySm" className="px-1 text-on-surface-variant">
          Only an admin can invite people or change roles.
        </AppText>
      )}

      {pending.length > 0 ? (
        <View className="gap-3 pt-1">
          <AppText variant="headlineMd" className="px-1" accessibilityRole="header">
            Pending invitations
          </AppText>
          <View className="overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest">
            {pending.map((invitation, index) => (
              <Fragment key={invitation.id}>
                {index > 0 ? <View className="mx-4 h-px bg-outline-variant" /> : null}
                <View className="flex-row items-center gap-3 px-4 py-3">
                  <View className="h-11 w-11 items-center justify-center rounded-full bg-surface-container">
                    <Ionicons name="mail-outline" size={20} color={colors.onSurfaceVariant} />
                  </View>
                  <View className="flex-1 gap-0.5">
                    <AppText variant="bodyMd" className="font-semibold" numberOfLines={1} accessibilityLabel={`Invitation for ${invitation.emailAddress}`}>
                      {invitation.emailAddress}
                    </AppText>
                    <View className="flex-row items-center gap-1.5">
                      <RoleChip role={invitation.role} />
                      <AppText variant="bodySm" className="text-on-surface-variant">
                        pending
                      </AppText>
                    </View>
                  </View>
                  <Button
                    title="Revoke"
                    variant="secondary"
                    size="sm"
                    loading={busyId === invitation.id}
                    onPress={() =>
                      void run(invitation.id, () => invitation.revoke(), () => void invitations?.revalidate?.())
                    }
                  />
                </View>
              </Fragment>
            ))}
          </View>
          {invitations?.hasNextPage ? (
            <Button title="Show more invitations" variant="secondary" size="sm" loading={invitations.isFetching} onPress={() => invitations.fetchNext()} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
