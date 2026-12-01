import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";

interface PriceBarProps {
  pricePerNight: number;
  total: number;
  minNights: number;
  onBook: () => void;
}

export const PRICE_BAR_HEIGHT = 96;

export function PriceBar({ pricePerNight, total, minNights, onBook }: PriceBarProps) {
  const insets = useSafeAreaInsets();

  return (
    <View
      className="absolute inset-x-0 bottom-0 flex-row items-center justify-between gap-md border-t border-surface-container-high bg-surface-container-lowest px-5 pt-3 shadow-level-4"
      style={{ minHeight: PRICE_BAR_HEIGHT, paddingBottom: 16 + insets.bottom }}
    >
      <View>
        <View className="flex-row items-baseline gap-1">
          <AppText variant="headline2xl" numeric>
            ${pricePerNight}
          </AppText>
          <AppText variant="bodyLg">/ night</AppText>
        </View>
        <AppText variant="headlineSm" numeric className="text-on-surface-variant">
          ${total} total for {minNights} {minNights === 1 ? "night" : "nights"}
        </AppText>
      </View>
      <Button title="Book this stay" size="lg" onPress={onBook} className="h-15 max-w-47.5 flex-1" />
    </View>
  );
}
