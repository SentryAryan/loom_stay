import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useStayDetails } from "@/features/stay-details/use-stay-details";

import { formatMoney, formatShortDate } from "./calendar-model";
import type { BookingSummary } from "./types";

// One booked stay. The title and photo come from the stay itself; the dates and amount from the booking.
export function TripRow({ booking }: { booking: BookingSummary }) {
  const { stay } = useStayDetails(booking.stayId);
  const title = stay?.title ?? "Your stay";
  const photo = stay?.images[0];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${formatShortDate(booking.checkIn)} to ${formatShortDate(booking.checkOut)}`}
      onPress={() => router.push({ pathname: "/stay/[id]", params: { id: booking.stayId } })}
      className="flex-row gap-md rounded-2xl bg-surface-container-lowest p-md active:opacity-70"
    >
      <View className="size-20 overflow-hidden rounded-xl bg-surface-container-high">
        {photo ? <Image source={{ uri: photo.url }} accessibilityLabel={photo.alt} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : null}
      </View>
      <View className="flex-1 justify-center gap-1">
        <AppText variant="headlineSm" numberOfLines={2}>
          {title}
        </AppText>
        <AppText variant="bodyMd" className="text-on-surface-variant">
          {formatShortDate(booking.checkIn)} to {formatShortDate(booking.checkOut)} · {booking.guests} {booking.guests === 1 ? "guest" : "guests"}
        </AppText>
        <AppText variant="bodySm" numeric className="text-on-surface-variant">
          Paid {formatMoney(booking.amountMinor, booking.currency)}
        </AppText>
      </View>
    </Pressable>
  );
}
