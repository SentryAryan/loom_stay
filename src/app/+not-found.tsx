import { useAuth } from "@clerk/expo";
import { Redirect } from "expo-router";
import { View } from "react-native";

// A signed-in guest who opens "/" (a cold start), or whose sign-in screen was just removed by the
// route guards, finds no matching screen. Send them to Home, and everyone else back to the start.
// The blank surface keeps the moment before the redirect from showing anything.
export default function NotFound() {
  const { isSignedIn } = useAuth();
  return (
    <View className="flex-1 bg-surface">
      <Redirect href={isSignedIn ? "/home" : "/"} />
    </View>
  );
}
