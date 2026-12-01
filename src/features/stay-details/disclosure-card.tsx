import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

interface DisclosureCardProps {
  icon: "chatbox-ellipses-outline" | "document-text-outline";
  /** The first card has a tinted icon tile; the second shows the bare icon (as in the design). */
  tile?: boolean;
  title: string;
  subtitle: string;
  /** Set for a card that opens text inline; leave out for a card that navigates (`children` unused). */
  isOpen?: boolean;
  onPress: () => void;
  children?: ReactNode;
}

// Tinted card that opens its text inline. The header is the only Pressable, and the opened text
// is a sibling of it, so there is no button inside a button on web.
export function DisclosureCard({ icon, tile = false, title, subtitle, isOpen, onPress, children }: DisclosureCardProps) {
  const colors = useThemeColors();

  return (
    <View className="overflow-hidden rounded-2xl bg-tertiary-fixed">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${subtitle}`}
        accessibilityState={isOpen === undefined ? undefined : { expanded: isOpen }}
        onPress={onPress}
        className="min-h-17 flex-row items-center gap-3.5 py-3 pl-3 pr-4 transition-opacity duration-150 active:opacity-80"
      >
        <View
          className={`h-13 w-13 items-center justify-center ${tile ? "rounded-lg bg-tertiary-fixed-low" : ""}`}
        >
          <Ionicons name={icon} size={26} color={colors.onTertiaryFixedVariant} />
        </View>
        <View className="flex-1 gap-0.5">
          <AppText variant="headlineMd" className="text-on-tertiary-fixed">
            {title}
          </AppText>
          <AppText variant="bodyMd" className="text-on-tertiary-fixed-variant">
            {subtitle}
          </AppText>
        </View>
        <Ionicons name={isOpen ? "chevron-down" : "chevron-forward"} size={22} color={colors.onTertiaryFixed} />
      </Pressable>
      {isOpen ? <View className="gap-md px-md pb-md pt-xs">{children}</View> : null}
    </View>
  );
}
