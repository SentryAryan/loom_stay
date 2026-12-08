import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Fragment } from "react";
import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

import { isUpcomingBooking } from "./host-format";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "./host-states";
import type { HostResource } from "./use-host-data";
import type { HostBooking, HostStay } from "./types";

interface StaysTabProps {
  stays: HostResource<{ stays: HostStay[] }> & { retry: () => void };
  bookings: HostResource<{ bookings: HostBooking[] }>;
  today: string;
}

function averageRating(stays: readonly HostStay[]): string {
  const rated = stays.filter((stay) => typeof stay.rating === "number");
  if (rated.length === 0) return "–";
  return (rated.reduce((sum, stay) => sum + (stay.rating ?? 0), 0) / rated.length).toFixed(1);
}

function StatTile({ value, label }: { value: string; label: string }) {
  return (
    <View className="flex-1 items-center rounded-2xl border border-outline-variant bg-surface-container-lowest px-2 py-3">
      <AppText variant="headlineLg" numeric>
        {value}
      </AppText>
      <AppText variant="bodySm" className="text-on-surface-variant">
        {label}
      </AppText>
    </View>
  );
}

function StayLine({ stay, upcoming }: { stay: HostStay; upcoming: number }) {
  const colors = useThemeColors();
  const place = [stay.city, stay.state].filter(Boolean).join(", ");
  return (
    <View className="flex-row items-center gap-3.5 p-3" accessible accessibilityLabel={`${stay.title ?? "Stay"}, ${place}`}>
      <View className="h-18 w-18 overflow-hidden rounded-xl bg-surface-container-high">
        {stay.imageUri ? (
          <Image source={{ uri: stay.imageUri }} contentFit="cover" accessibilityLabel={stay.imageAlt} style={StyleSheet.absoluteFill} />
        ) : null}
      </View>
      <View className="flex-1 gap-0.5">
        <AppText variant="headlineSm" numberOfLines={2}>
          {stay.title ?? "Untitled stay"}
        </AppText>
        <AppText variant="bodyMd" className="text-on-surface-variant" numberOfLines={1}>
          {place}
        </AppText>
        <View className="flex-row items-center gap-2.5">
          {typeof stay.rating === "number" ? (
            <View className="flex-row items-center gap-1">
              <Ionicons name="star" size={14} color={colors.secondaryContainer} />
              <AppText variant="bodyMd" numeric>
                {stay.rating.toFixed(1)}
              </AppText>
            </View>
          ) : null}
          {typeof stay.pricePerNight === "number" ? (
            <AppText variant="bodyMd" numeric className="text-on-surface-variant">
              ${stay.pricePerNight} / night
            </AppText>
          ) : null}
        </View>
      </View>
      {upcoming > 0 ? (
        <View className="h-6 justify-center rounded-full bg-success-container px-2.5">
          <AppText variant="labelSm" numeric className="text-on-success-container">
            {upcoming} ahead
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

export function StaysTab({ stays, bookings, today }: StaysTabProps) {
  const upcomingBookings = bookings.status === "ready" ? bookings.data.bookings.filter((b) => isUpcomingBooking(b, today)) : null;

  if (stays.status === "loading") return <LoadingBlock label="Loading your stays" />;
  if (stays.status === "error") return <ErrorBlock code={stays.code} onRetry={stays.retry} />;

  const list = stays.data.stays;
  return (
    <View className="gap-3">
      <View className="flex-row gap-2.5">
        <StatTile value={String(list.length)} label="Stays" />
        <StatTile value={upcomingBookings ? String(upcomingBookings.length) : "–"} label="Upcoming" />
        <StatTile value={averageRating(list)} label="Rating" />
      </View>
      <AppText variant="headlineMd" className="px-1" accessibilityRole="header">
        Your stays
      </AppText>
      {list.length === 0 ? (
        <EmptyBlock title="No stays linked yet" body="The Loom Stay team links your stays to this company. Check back soon." />
      ) : (
        <View className="overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest">
          {list.map((stay, index) => (
            <Fragment key={stay.id}>
              {index > 0 ? <View className="mx-3 h-px bg-outline-variant" /> : null}
              <StayLine stay={stay} upcoming={upcomingBookings?.filter((b) => b.propertyId === stay.id).length ?? 0} />
            </Fragment>
          ))}
        </View>
      )}
      <AppText variant="bodySm" className="px-1 text-on-surface-variant">
        Stays are linked to your company by the Loom Stay team. Editing stays comes later.
      </AppText>
    </View>
  );
}
