import { useOrganization, useOrganizationList } from "@clerk/expo";
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { posthog } from "@/config/posthog";

import { todayIso } from "../booking/calendar-model";
import { BookingsTab } from "./bookings-tab";
import { HostHeader } from "./host-header";
import { EmptyBlock, LoadingBlock } from "./host-states";
import { HostTabs, type HostTabId } from "./host-tabs";
import { StaysTab } from "./stays-tab";
import { TeamTab } from "./team-tab";
import { useHostBookings, useHostStays } from "./use-host-data";

// The host dashboard: company switcher, three tabs. A guest with no company is sent to create one;
// a guest whose companies exist but none is active gets the first one activated.
export function HostDashboard() {
  const insets = useSafeAreaInsets();
  const { isLoaded: isOrgLoaded, organization, membership } = useOrganization();
  const { isLoaded: isListLoaded, userMemberships, setActive } = useOrganizationList({ userMemberships: { infinite: true } });
  const [tab, setTab] = useState<HostTabId>("stays");

  const orgId = organization?.id ?? null;
  const stays = useHostStays(orgId);
  const bookings = useHostBookings(orgId);
  const today = useMemo(() => todayIso(), []);

  const companies = useMemo(
    () => (userMemberships.data ?? []).map((m) => ({ id: m.organization.id, name: m.organization.name })),
    [userMemberships.data],
  );
  const isSettled = isOrgLoaded && isListLoaded && !userMemberships.isLoading;

  // Runs once, when the lists first settle: a guest who opens the dashboard with no active company gets
  // the first one (or is sent to create one). It never runs again, so being removed from the company on
  // screen, or choosing "Switch to guest", is not undone by it.
  const hasStartRun = useRef(false);
  const [hasActivationEnded, setHasActivationEnded] = useState(false);
  useEffect(() => {
    if (!isSettled || hasStartRun.current) return;
    hasStartRun.current = true;
    if (organization) return;
    if (companies.length === 0) {
      router.replace("/host/create");
      return;
    }
    const activation = setActive?.({ organization: companies[0].id });
    void Promise.resolve(activation)
      .catch(() => undefined)
      .finally(() => setHasActivationEnded(true));
  }, [isSettled, organization, companies, setActive]);

  useEffect(() => {
    if (orgId && membership) posthog?.capture("host_dashboard_opened", { role: membership.role });
  }, [orgId, membership]);

  function selectTab(next: HostTabId) {
    setTab(next);
    if (next === "bookings") posthog?.capture("host_bookings_viewed");
  }

  function leaveHosting() {
    router.replace("/profile");
    void setActive?.({ organization: null });
  }

  return (
    <ScrollView
      className="flex-1 bg-surface"
      contentContainerClassName="gap-3.5 px-4"
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <HostHeader
        companyName={organization?.name ?? "Your company"}
        companies={companies}
        activeId={orgId}
        onBack={() => (router.canGoBack() ? router.back() : router.replace("/profile"))}
        onSelect={(id) => void setActive?.({ organization: id })}
        onCreate={() => router.push("/host/create")}
        onLeaveHosting={leaveHosting}
      />
      <HostTabs active={tab} onChange={selectTab} />
      {!organization ? (
        <View>
          {hasActivationEnded && isSettled ? (
            <EmptyBlock title="No company selected" body="Pick a company from the switcher above, or go back to the guest app." />
          ) : (
            <LoadingBlock label="Opening your company" />
          )}
        </View>
      ) : tab === "stays" ? (
        <StaysTab stays={stays} bookings={bookings} today={today} />
      ) : tab === "bookings" ? (
        <BookingsTab bookings={bookings} stays={stays} today={today} />
      ) : (
        <TeamTab />
      )}
    </ScrollView>
  );
}
