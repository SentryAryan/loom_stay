import Constants from "expo-constants";
import { Platform } from "react-native";

/**
 * Where the app's API routes live, or null when there is nowhere to send the request.
 * - Web: its own origin.
 * - Native: the deployed origin in EXPO_PUBLIC_API_ORIGIN (public, not a secret), set per build
 *   profile in eas.json. In development it falls back to the Metro host, which serves the routes.
 */
export function apiUrl(path: string): string | null {
  if (Platform.OS === "web") return path;
  const configured = process.env.EXPO_PUBLIC_API_ORIGIN;
  if (configured) return `${configured.replace(/\/$/, "")}${path}`;
  const devHost = __DEV__ ? Constants.expoConfig?.hostUri : undefined;
  return devHost ? `http://${devHost}${path}` : null;
}
