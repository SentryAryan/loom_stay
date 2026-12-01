import { useLocalSearchParams } from "expo-router";

import { StayDetailsScreen } from "@/features/stay-details/stay-details-screen";

export default function StayRoute() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  return <StayDetailsScreen key={id} id={id} from={from} />;
}
