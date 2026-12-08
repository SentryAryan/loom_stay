import { useLocalSearchParams } from "expo-router";

import { HostBlockedDatesScreen } from "@/features/host/host-blocked-dates";

export default function BlockedDatesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <HostBlockedDatesScreen stayId={String(id)} />;
}
