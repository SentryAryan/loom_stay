import { useLocalSearchParams } from "expo-router";

import { AskStayScreen } from "@/features/ask-stay/ask-stay-screen";

export default function AskRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AskStayScreen key={id} id={id} />;
}
