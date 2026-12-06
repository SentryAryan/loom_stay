import { useLocalSearchParams } from "expo-router";

import { BookingScreen } from "@/features/booking/booking-screen";

// `from` only tells analytics where the guest came from: details or the Ask chat.
export default function BookRoute() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  return <BookingScreen key={id} id={id} source={from === "ask" ? "ask" : "details"} />;
}
