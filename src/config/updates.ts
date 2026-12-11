import * as Updates from "expo-updates";
import { Platform } from "react-native";

/**
 * Checks for a JS-only OTA update in the background on native release builds.
 * Downloads it when one exists but deliberately does not reload: the update
 * applies at the next cold start, so whatever the guest is doing (a booking,
 * a payment) is never interrupted. Every failure (offline, update server
 * unreachable, dev build) is swallowed — updates must never block the app.
 * Web is a no-op: expo-updates does nothing there.
 */
export async function checkForOtaUpdate(): Promise<void> {
  if (Platform.OS === "web" || __DEV__) return;
  try {
    if (!Updates.isEnabled) return;
    const result = await Updates.checkForUpdateAsync();
    if (result.isAvailable) await Updates.fetchUpdateAsync();
  } catch {
    // Offline or no update reachable: stay on the current version.
  }
}
