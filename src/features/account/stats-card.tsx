import { Ionicons } from "@expo/vector-icons";
import { Fragment } from "react";
import { View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

interface Stat {
  label: string;
  value: string;
  showStar?: boolean;
}

// The three-number strip under the header: Trips, Saved, Rating.
export function StatsCard({ stats }: { stats: readonly Stat[] }) {
  const colors = useThemeColors();

  return (
    <View className="h-16 flex-row items-center rounded-[20px] border border-surface-container-high bg-surface-container-lowest">
      {stats.map((stat, index) => (
        <Fragment key={stat.label}>
          {index > 0 ? <View className="h-9 w-px bg-surface-container-high" /> : null}
          <View accessible accessibilityLabel={`${stat.value} ${stat.label}`} className="flex-1 items-center">
            <View className="flex-row items-center gap-1">
              {stat.showStar ? <Ionicons name="star" size={18} color={colors.secondaryContainer} /> : null}
              <AppText variant="headlineLg" numeric>
                {stat.value}
              </AppText>
            </View>
            <AppText variant="bodySm" className="text-on-surface-variant">
              {stat.label}
            </AppText>
          </View>
        </Fragment>
      ))}
    </View>
  );
}
