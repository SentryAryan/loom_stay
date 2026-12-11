import "@/config/web-polyfills";
import { ClerkProvider, useAuth, useUser } from "@clerk/expo";
import "../../global.css";
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/plus-jakarta-sans";
import { Stack, router, usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { colorScheme } from "react-native-css";
import { useEffect, useLayoutEffect, useRef } from "react";
import { PostHogProvider } from "posthog-react-native";

import { posthog } from "@/config/posthog";
import { checkForOtaUpdate } from "@/config/updates";
import { isDeleteResumePending } from "@/features/account/resume-delete";
import { tokenCache } from "@/features/auth/token-cache";
import { FavoritesProvider } from "@/features/stays/favorites";
import { SearchStateProvider } from "@/features/stays/search-state";
import { FILTER_DETENT, INVITE_DETENT, SORT_DETENT } from "@/features/stays/sheet-detents";
import { useResolvedScheme, useThemePreference } from "@/features/theme/theme-preference";
import { useThemeColors } from "@/theme";

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";

if (!publishableKey) {
  throw new Error("Missing EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY. Add your key to .env.local.\nRun: 1) clerk auth login  2) clerk link  3) clerk env pull — then restart the dev server.");
}

SplashScreen.preventAutoHideAsync();

const sheetOptions = {
  presentation: "formSheet",
  headerShown: false,
  sheetGrabberVisible: true,
  sheetCornerRadius: 24,
} as const;

export default function RootLayout() {
  const colors = useThemeColors();
  const scheme = useResolvedScheme();
  const { isLoaded: isThemeLoaded } = useThemePreference();

  // The CSS dark media query reads its own copy of the scheme, which can stay
  // stale on Android. Push the scheme on screen (the guest's Appearance choice,
  // else the system's) into it so classNames match.
  useLayoutEffect(() => {
    colorScheme.set(scheme);
  }, [scheme]);
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.background);
  }, [colors.background]);

  // Background OTA check on native release builds (no-op on web/dev). A found
  // update downloads now and applies at the next cold start; see config/updates.ts.
  useEffect(() => {
    void checkForOtaUpdate();
  }, []);

  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  // Wait for the saved Appearance choice too, so a forced theme never flashes the system one first.
  const isReady = (fontsLoaded || fontError != null) && isThemeLoaded;

  if (!isReady) return null;

  const content = (
    <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
      <SearchStateProvider>
        <FavoritesProvider>
          <PostHogIdentity />
          <StatusBar style="auto" />
          <RootNavigator />
        </FavoritesProvider>
      </SearchStateProvider>
    </ClerkProvider>
  );

  return posthog ? <PostHogProvider client={posthog}>{content}</PostHogProvider> : content;
}

function PostHogIdentity() {
  const { isLoaded, user } = useUser();
  const identifiedUserId = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!isLoaded) return;

    if (!user) {
      if (identifiedUserId.current) {
        posthog?.reset();
        identifiedUserId.current = undefined;
      }
      return;
    }

    if (identifiedUserId.current === user.id) return;

    if (identifiedUserId.current) posthog?.reset();

    posthog?.identify(user.id, {
      $set: {
        ...(user.primaryEmailAddress?.emailAddress ? { $email: user.primaryEmailAddress.emailAddress } : {}),
        ...(user.fullName ? { $name: user.fullName } : {}),
        ...(user.firstName ? { $first_name: user.firstName } : {}),
        ...(user.lastName ? { $last_name: user.lastName } : {}),
      },
    });
    identifiedUserId.current = user.id;
  }, [isLoaded, user]);

  return null;
}

// Signed-out guests see onboarding and the auth screens; signed-in guests see the
// app. Guards are client-side UX only: anything sensitive must be checked server-side.
function RootNavigator() {
  const colors = useThemeColors();
  const { isLoaded, isSignedIn } = useAuth();
  const pathname = usePathname();

  useEffect(() => {
    posthog?.screen(pathname);
  }, [pathname]);

  // Keep the splash up until Clerk has restored the saved session, so a signed-in
  // guest never sees a flash of onboarding on a cold start.
  useEffect(() => {
    if (isLoaded) void SplashScreen.hideAsync();
  }, [isLoaded]);

  // Back to Delete account after a fresh sign-in started from that section.
  useEffect(() => {
    if (isLoaded && isSignedIn && isDeleteResumePending()) router.replace("/account/personal-info");
  }, [isLoaded, isSignedIn]);

  if (!isLoaded) return null;

  return (
    <Stack
      screenOptions={{
        contentStyle: { backgroundColor: colors.background },
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.onSurface,
      }}
    >
      <Stack.Screen name="sso-callback" options={{ headerShown: false }} />
      <Stack.Screen name="accept-invite" options={{ headerShown: false }} />
      {/* Right after sign-in the old URL has no screen for a moment; without this its header flashed "Not Found". */}
      <Stack.Screen name="+not-found" options={{ headerShown: false }} />
      <Stack.Protected guard={!isSignedIn}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!!isSignedIn}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="design-system" />
        <Stack.Screen name="stay/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="ask/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="book/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="account/personal-info" options={{ headerShown: false }} />
        <Stack.Screen name="host/index" options={{ headerShown: false }} />
        <Stack.Screen name="host/create" options={{ headerShown: false }} />
        <Stack.Screen name="host/stay/new" options={{ headerShown: false }} />
        <Stack.Screen name="host/stay/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="host/stay/[id]/blocked" options={{ headerShown: false }} />
        {/* Bottom sheets opened from the Search tab. Android draws no native header in a sheet. */}
        <Stack.Screen
          name="filters"
          options={{ ...sheetOptions, sheetAllowedDetents: [FILTER_DETENT], contentStyle: { backgroundColor: colors.surface } }}
        />
        <Stack.Screen
          name="host/invite"
          options={{ ...sheetOptions, sheetAllowedDetents: [INVITE_DETENT], contentStyle: { backgroundColor: colors.surface } }}
        />
        <Stack.Screen
          name="sort"
          options={{ ...sheetOptions, sheetAllowedDetents: [SORT_DETENT], contentStyle: { backgroundColor: colors.surface } }}
        />
      </Stack.Protected>
    </Stack>
  );
}