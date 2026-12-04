import { Ionicons } from "@expo/vector-icons";
import { Fragment, type ReactNode } from "react";
import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

export interface MenuItem {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  /** Small line under the row, e.g. "Coming soon". */
  note?: string | null;
}

// A titled group of rows on a low surface, like "Account" and "Preferences" in the design.
export function MenuSection({ title, items }: { title: string; items: readonly MenuItem[] }) {
  const colors = useThemeColors();

  return (
    <View className="gap-2 rounded-3xl bg-surface-container-low px-2 pb-2 pt-3">
      <AppText variant="headlineMd" className="px-2" accessibilityRole="header">
        {title}
      </AppText>
      <View className="rounded-2xl bg-surface-container-lowest px-2">
        {items.map((item, index) => (
          <Fragment key={item.key}>
            {index > 0 ? <View className="ml-13.5 h-px bg-surface-container-high" /> : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={item.note ? `${item.label}. ${item.note}` : item.label}
              onPress={item.onPress}
              className="min-h-13 flex-row items-center gap-3.5 transition-opacity duration-150 active:opacity-70"
            >
              <View className="h-10 w-10 items-center justify-center rounded-xl bg-surface-container">
                <Ionicons name={item.icon} size={20} color={colors.onSurface} />
              </View>
              <View className="flex-1 py-2">
                <AppText variant="bodyLg" className="font-medium">
                  {item.label}
                </AppText>
                {item.note ? (
                  <AppText variant="bodySm" className="text-on-surface-variant">
                    {item.note}
                  </AppText>
                ) : null}
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.onSurface} />
            </Pressable>
          </Fragment>
        ))}
      </View>
    </View>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <View className="flex-row items-center">{children}</View>;
}
