import { useClerk, useUser } from "@clerk/expo";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Platform, View } from "react-native";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { posthog } from "@/config/posthog";
import { readInviteLink } from "@/features/host/invite-link";
import { useAcceptInvite } from "@/features/host/use-accept-invite";
import { useThemeColors } from "@/theme";

// The invitation email's button opens this screen, whether or not the guest is signed in. Once signed
// in, Profile shows the company under "Hosting" (or the invitation under "Invitations" if it still waits).
export default function AcceptInvite() {
  const colors = useThemeColors();
  const params = useLocalSearchParams<{ __clerk_ticket?: string; __clerk_status?: string }>();
  const link = useMemo(() => readInviteLink(params), [params]);
  const { state, message } = useAcceptInvite(link);
  const { user } = useUser();
  const { signOut } = useClerk();
  const [isSigningOut, setIsSigningOut] = useState(false);

  // Signing out hands the link to the signed-out flow, which accepts the invitation with its ticket.
  async function switchAccount() {
    setIsSigningOut(true);
    // Web reloads right after sign out, so reset analytics first (same as the Sign out button).
    posthog?.reset();
    // Clerk sends a signed-out web guest to "/" by default, which would drop the invitation ticket from the
    // address. Returning to this very link keeps it, so the signed-out flow can accept it after the reload.
    const returnTo = Platform.OS === "web" && typeof window !== "undefined" ? window.location.href : undefined;
    await signOut(returnTo ? { redirectUrl: returnTo } : undefined).catch(() => undefined);
    setIsSigningOut(false);
  }

  useEffect(() => {
    if (state === "signed_in") router.replace("/profile");
  }, [state]);

  return (
    <View className="flex-1 items-center justify-center gap-md bg-surface px-lg">
      {state === "wrong_account" ? (
        <>
          <AppText variant="headlineSm" className="text-center">
            This invitation is for another account
          </AppText>
          <AppText variant="bodyLg" className="text-center text-on-surface-variant">
            You&apos;re signed in as {user?.primaryEmailAddress?.emailAddress ?? "another account"}. Sign out to accept it as the person it was sent to.
          </AppText>
          <Button title="Sign out and accept" loading={isSigningOut} onPress={() => void switchAccount()} />
          <Button title="Stay signed in" variant="secondary" onPress={() => router.replace("/profile")} />
        </>
      ) : state === "failed" ? (
        <>
          <AppText variant="headlineSm" className="text-center">
            Invitation problem
          </AppText>
          <AppText variant="bodyLg" accessibilityLiveRegion="polite" className="text-center text-on-surface-variant">
            {message}
          </AppText>
          <Button title="Go to sign in" onPress={() => router.replace("/sign-in")} />
        </>
      ) : (
        <>
          <ActivityIndicator color={colors.primaryContainer} />
          <AppText variant="bodyLg" className="text-on-surface-variant">
            Accepting your invitation…
          </AppText>
        </>
      )}
    </View>
  );
}
