import { Platform } from "react-native";

const SSO_CALLBACK_PATH = "/sso-callback";

// Where the browser sends the guest back after Google.
// - Android and iOS: the app's own scheme, which is on Clerk's redirect URL allowlist. Google
//   sign-in needs a development or production build. Expo Go can't receive loomstay://, and the
//   exp:// links it can receive change with every dev server address and were never handed back
//   by the browser.
// - Web: Clerk's web callback only accepts http(s), so it is this page's own origin. The popup
//   lands on /sso-callback, where WebBrowser.maybeCompleteAuthSession() hands the result back to
//   the opener and closes the popup.
export function getSsoRedirectUrl(): string {
  if (Platform.OS === "web") return `${window.location.origin}${SSO_CALLBACK_PATH}`;
  return `loomstay:/${SSO_CALLBACK_PATH}`;
}
