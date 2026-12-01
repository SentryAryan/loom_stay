import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { posthog } from "@/config/posthog";

import { setThemePreference, THEME_PREFERENCES, useThemePreference, type ThemePreference } from "./theme-preference";

const LABELS: Record<ThemePreference, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

// TEMPORARY placement on the Profile screen; it works for real (saved, applied on all platforms)
// and moves into the full profile page later.
export function ThemeSwitcher() {
  const { preference } = useThemePreference();

  function handleSelect(next: ThemePreference) {
    if (next === preference) return;
    setThemePreference(next);
    posthog?.capture("appearance_changed", { theme: next });
  }

  return (
    <View className="gap-sm">
      <AppText variant="labelMd" className="text-on-surface-variant">
        Appearance
      </AppText>
      <View accessibilityRole="radiogroup" className="flex-row gap-xs rounded-full bg-surface-container p-xs">
        {THEME_PREFERENCES.map((option) => {
          const isSelected = option === preference;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityLabel={`${LABELS[option]} theme`}
              accessibilityState={{ selected: isSelected }}
              onPress={() => handleSelect(option)}
              // The active: variant must be on every state: adding it later resets the pressable.
              className={`min-h-11 flex-1 items-center justify-center rounded-full active:opacity-70 ${
                isSelected ? "bg-primary-container" : "bg-transparent"
              }`}
            >
              <AppText
                variant="headlineSm"
                className={isSelected ? "text-on-primary-container" : "text-on-surface-variant"}
              >
                {LABELS[option]}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
