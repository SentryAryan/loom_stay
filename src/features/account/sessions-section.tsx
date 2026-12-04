import { Ionicons } from "@expo/vector-icons";
import { useSession, useUser } from "@clerk/expo";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { posthog } from "@/config/posthog";
import { useThemeColors } from "@/theme";

import { describeSession } from "./profile-helpers";

// The session type Clerk returns from user.getSessions().
type SessionWithActivitiesResource = Awaited<
  ReturnType<NonNullable<ReturnType<typeof useUser>["user"]>["getSessions"]>
>[number];

function newestFirst(sessions: SessionWithActivitiesResource[]): SessionWithActivitiesResource[] {
  return [...sessions].sort((a, b) => b.lastActiveAt.getTime() - a.lastActiveAt.getTime());
}

type LoadState = { status: "loading" } | { status: "error" } | { status: "ready"; sessions: SessionWithActivitiesResource[] };

function lastActive(session: SessionWithActivitiesResource): string {
  return new Date(session.lastActiveAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

// Where the guest is signed in, with a way to end the other sessions.
export function SessionsSection() {
  const colors = useThemeColors();
  const { user } = useUser();
  const { session: current } = useSession();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const sessions = await user.getSessions();
      setState({ status: "ready", sessions: newestFirst(sessions) });
    } catch {
      setState({ status: "error" });
    }
  }, [user]);

  // The first load starts from the initial "loading" state, so no state is set before the await.
  useEffect(() => {
    if (!user) return;
    let isCurrent = true;
    user
      .getSessions()
      .then((sessions) => isCurrent && setState({ status: "ready", sessions: newestFirst(sessions) }))
      .catch(() => isCurrent && setState({ status: "error" }));
    return () => {
      isCurrent = false;
    };
  }, [user]);

  async function revoke(target: SessionWithActivitiesResource) {
    setBusyId(target.id);
    setNotice(null);
    try {
      await target.revoke();
      posthog?.capture("account_session_revoked");
      await load();
    } catch {
      setNotice("We couldn't sign that device out. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function revokeOthers(others: SessionWithActivitiesResource[]) {
    setBusyId("all");
    setNotice(null);
    try {
      await Promise.all(others.map((item) => item.revoke()));
      posthog?.capture("account_session_revoked", { scope: "others" });
      await load();
    } catch {
      setNotice("We couldn't sign every device out. Try again.");
      await load();
    } finally {
      setBusyId(null);
    }
  }

  const others = state.status === "ready" ? state.sessions.filter((item) => item.id !== current?.id) : [];

  return (
    <View className="gap-md">
      <AppText variant="headlineMd" accessibilityRole="header">
        Devices & sessions
      </AppText>

      {state.status === "loading" ? <ActivityIndicator color={colors.primaryContainer} accessibilityLabel="Loading sessions" /> : null}
      {state.status === "error" ? (
        <View className="items-start gap-sm">
          <AppText variant="bodyMd" className="text-error">We could not load your sessions.</AppText>
          <Button
            title="Try again"
            variant="secondary"
            size="sm"
            onPress={() => {
              setState({ status: "loading" });
              void load();
            }}
          />
        </View>
      ) : null}
      {state.status === "ready" && state.sessions.length === 0 ? (
        <AppText variant="bodyMd" className="text-on-surface-variant">No active sessions found.</AppText>
      ) : null}

      {state.status === "ready"
        ? state.sessions.map((item) => {
            const { device, place } = describeSession(item.latestActivity ?? {});
            const isCurrent = item.id === current?.id;
            return (
              <View key={item.id} className="flex-row items-center gap-3.5 rounded-2xl bg-surface-container-low p-3">
                <View className="h-10 w-10 items-center justify-center rounded-xl bg-surface-container">
                  <Ionicons name={item.latestActivity?.isMobile ? "phone-portrait-outline" : "laptop-outline"} size={20} color={colors.onSurface} />
                </View>
                <View className="flex-1">
                  <AppText variant="bodyLg" className="font-medium">
                    {device}
                    {isCurrent ? " · This device" : ""}
                  </AppText>
                  <AppText variant="bodySm" className="text-on-surface-variant">
                    {[place, `Active ${lastActive(item)}`].filter(Boolean).join(" · ")}
                  </AppText>
                </View>
                {isCurrent ? null : (
                  <Button title="Sign out" variant="ghost" size="sm" loading={busyId === item.id} disabled={busyId !== null} onPress={() => void revoke(item)} />
                )}
              </View>
            );
          })
        : null}

      {notice ? <AppText variant="bodyMd" accessibilityLiveRegion="polite" className="text-error">{notice}</AppText> : null}
      {others.length > 0 ? (
        <Button title="Sign out of other devices" variant="secondary" loading={busyId === "all"} disabled={busyId !== null} onPress={() => void revokeOthers(others)} />
      ) : null}
    </View>
  );
}
