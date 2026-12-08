import { useLocalSearchParams } from "expo-router";

import { HostStayScreen } from "@/features/host/host-stay-screen";

export default function EditStayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <HostStayScreen id={String(id)} />;
}
