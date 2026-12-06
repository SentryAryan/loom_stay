import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { todayIso } from "@/features/booking/calendar-model";
import { TripRow } from "@/features/booking/trip-row";
import { useBookings } from "@/features/booking/use-bookings";
import { useThemeColors } from "@/theme";

function Notice({ icon, title, body, action }: { icon: "calendar-outline" | "cloud-offline-outline"; title: string; body: string; action: { title: string; onPress: () => void } }) {
  const colors = useThemeColors();
  return (
    <View accessibilityLiveRegion="polite" className="flex-1 items-center justify-center gap-lg px-xl">
      <View className="size-20 items-center justify-center rounded-full bg-surface-container">
        <Ionicons name={icon} size={32} color={colors.onSurface} />
      </View>
      <View className="items-center gap-sm">
        <AppText variant="headlineXl" accessibilityRole="header">
          {title}
        </AppText>
        <AppText variant="bodyLg" className="text-center text-on-surface-variant">
          {body}
        </AppText>
      </View>
      <Button title={action.title} onPress={action.onPress} />
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-md">
      <AppText variant="headlineMd" accessibilityRole="header">
        {title}
      </AppText>
      {children}
    </View>
  );
}

export default function Trips() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { status, bookings, retry } = useBookings();
  const today = todayIso();
  const upcoming = bookings.filter((b) => b.checkOut >= today).sort((a, b) => a.checkIn.localeCompare(b.checkIn));
  const past = bookings.filter((b) => b.checkOut < today);

  return (
    <View className="flex-1 bg-surface" style={{ paddingTop: insets.top }}>
      {status === "loading" ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.onSurfaceVariant} accessibilityLabel="Loading your trips" />
        </View>
      ) : null}
      {status === "error" ? (
        <Notice icon="cloud-offline-outline" title="Couldn't load your trips" body="Check your connection and try again." action={{ title: "Try again", onPress: retry }} />
      ) : null}
      {status === "ready" && bookings.length === 0 ? (
        <Notice icon="calendar-outline" title="No trips yet" body="Stays you book will show up here." action={{ title: "Find a stay", onPress: () => router.navigate("/search") }} />
      ) : null}
      {status === "ready" && bookings.length > 0 ? (
        <ScrollView contentContainerClassName="gap-lg px-5 py-md">
          <AppText variant="headlineXl" accessibilityRole="header">
            Your trips
          </AppText>
          {upcoming.length > 0 ? (
            <Section title="Upcoming">
              {upcoming.map((booking) => (
                <TripRow key={booking.id} booking={booking} />
              ))}
            </Section>
          ) : null}
          {past.length > 0 ? (
            <Section title="Past">
              {past.map((booking) => (
                <TripRow key={booking.id} booking={booking} />
              ))}
            </Section>
          ) : null}
        </ScrollView>
      ) : null}
    </View>
  );
}
