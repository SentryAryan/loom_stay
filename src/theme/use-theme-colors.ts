import { useResolvedScheme } from "@/features/theme/theme-preference";

import { darkColors, lightColors, type ThemeColors } from "./colors";

/** The color values for the scheme on screen (the guest's Appearance choice, else the system's). */
export function useThemeColors(): ThemeColors {
  return useResolvedScheme() === "dark" ? darkColors : lightColors;
}
