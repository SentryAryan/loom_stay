import { Ionicons } from "@expo/vector-icons";
import { View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

import { formatMoney, formatShortDate } from "./calendar-model";
import type { BookingSummary } from "./types";

export function DoneStep({ booking, title }: { booking: BookingSummary; title: string }) {
  const colors = useThemeColors();
  return (
    <View accessibilityLiveRegion="polite" className="items-center gap-md py-xl">
      <View className="size-20 items-center justify-center rounded-full bg-primary-fixed">
        <Ionicons name="checkmark" size={40} color={colors.primary} />
      </View>
      <AppText variant="headlineLg" accessibilityRole="header" className="text-center">
        You&apos;re booked
      </AppText>
      <View className="w-full gap-sm rounded-2xl bg-surface-container-lowest p-md">
        <AppText variant="headlineSm" numberOfLines={2}>
          {title}
        </AppText>
        <AppText variant="bodyMd" className="text-on-surface-variant">
          {formatShortDate(booking.checkIn)} to {formatShortDate(booking.checkOut)} · {booking.guests} {booking.guests === 1 ? "guest" : "guests"}
        </AppText>
        <AppText variant="bodyMd" numeric className="text-on-surface-variant">
          Paid {formatMoney(booking.amountMinor, booking.currency)}
        </AppText>
      </View>
    </View>
  );
}
