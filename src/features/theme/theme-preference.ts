import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";

import { darkColors, lightColors, type ThemeColors } from "@/theme/colors";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedScheme = "light" | "dark";

export const THEME_PREFERENCES: readonly ThemePreference[] = ["system", "light", "dark"];

const STORAGE_KEY = "loomstay.theme-preference";

interface ThemeState {
  preference: ThemePreference;
  isLoaded: boolean;
}

// The choice lives in a tiny module-level store (not a context) because the root layout
// needs it before any provider is mounted, and the splash waits until it is read.
let state: ThemeState = { preference: "system", isLoaded: false };
const listeners = new Set<() => void>();

function isThemePreference(value: unknown): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark";
}

function setState(next: ThemeState) {
  state = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// "AccentColor" -> "accent-color": colors.ts keys map one to one onto the CSS variables in global.css.
function toCssVariable(role: string): string {
  return `--${role.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

// Native: Appearance drives both useColorScheme and react-native-css. Web: the browser
// reads prefers-color-scheme from the OS and JS cannot change it, so a forced theme is
// written onto the root element as CSS variables (inline beats the media query).
function applyToPlatform(preference: ThemePreference) {
  if (Platform.OS !== "web") {
    Appearance.setColorScheme(preference === "system" ? "unspecified" : preference);
    return;
  }
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  const palette: ThemeColors | null =
    preference === "dark" ? darkColors : preference === "light" ? lightColors : null;
  for (const role of Object.keys(lightColors)) {
    const name = toCssVariable(role);
    if (palette) root.style.setProperty(name, palette[role as keyof ThemeColors]);
    else root.style.removeProperty(name);
  }
  root.style.colorScheme = palette ? preference : "";
}

async function readStored(): Promise<string | null> {
  if (Platform.OS === "web") return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
  return SecureStore.getItemAsync(STORAGE_KEY);
}

async function writeStored(value: ThemePreference): Promise<void> {
  if (Platform.OS === "web") {
    globalThis.localStorage?.setItem(STORAGE_KEY, value);
    return;
  }
  await SecureStore.setItemAsync(STORAGE_KEY, value);
}

/** Reads the saved choice once at startup. A failed read falls back to "system". */
export async function loadThemePreference(): Promise<void> {
  let stored: string | null = null;
  try {
    stored = await readStored();
  } catch {
    stored = null;
  }
  // A choice made while this read was in flight wins over the stored value.
  if (state.isLoaded) return;
  const preference = isThemePreference(stored) ? stored : "system";
  applyToPlatform(preference);
  setState({ preference, isLoaded: true });
}

export function setThemePreference(preference: ThemePreference): void {
  applyToPlatform(preference);
  setState({ preference, isLoaded: true });
  // Saving is best effort: the choice still applies for this run if storage fails.
  writeStored(preference).catch(() => {});
}

void loadThemePreference();

/** The saved choice, and whether it has been read yet. */
export function useThemePreference(): ThemeState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

/** The scheme actually on screen: the forced one, or the system's when set to "system". */
export function useResolvedScheme(): ResolvedScheme {
  const { preference } = useThemePreference();
  const systemScheme = useColorScheme();
  if (preference !== "system") return preference;
  return systemScheme === "dark" ? "dark" : "light";
}
