import { Ionicons } from "@expo/vector-icons";
import { Fragment, useState } from "react";
import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

import { bookingGuestLine, formatHostAmount, formatStayRange, isUpcomingBooking } from "./host-format";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "./host-states";
import type { HostBooking, HostStay } from "./types";
import type { HostResource } from "./use-host-data";

type Filter = "upcoming" | "past";

interface BookingsTabProps {
  bookings: HostResource<{ bookings: HostBooking[] }> & { retry: () => void };
  stays: HostResource<{ stays: HostStay[] }>;
  today: string;
}

function FilterChip({ label, isActive, onPress }: { label: string; isActive: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: isActive }}
      onPress={onPress}
      className={`h-9 items-center justify-center rounded-full border px-4 ${isActive ? "border-on-surface bg-on-surface active:opacity-90" : "border-outline bg-surface-container-lowest active:opacity-70"}`}
    >
      <AppText variant="labelMd" className={isActive ? "font-bold text-surface" : ""}>
        {label}
      </AppText>
    </Pressable>
  );
}

function BookingLine({ booking, stayTitle }: { booking: HostBooking; stayTitle: string }) {
  const colors = useThemeColors();
  const range = formatStayRange(booking.checkIn, booking.checkOut);
  const amount = formatHostAmount(booking.amountMinor, booking.currency);
  return (
    <View className="flex-row items-center gap-3 px-4 py-3.5" accessible accessibilityLabel={`${range}, ${stayTitle}, ${bookingGuestLine(booking)}, ${amount}`}>
      <View className="h-12 w-12 items-center justify-center rounded-xl bg-surface-container">
        <Ionicons name="calendar-outline" size={22} color={colors.onSurface} />
      </View>
      <View className="flex-1 gap-0.5">
        <AppText variant="headlineSm" numeric>
          {range}
        </AppText>
        <AppText variant="bodyMd" numberOfLines={1}>
          {stayTitle}
        </AppText>
        <AppText variant="bodySm" className="text-on-surface-variant" numberOfLines={1}>
          {bookingGuestLine(booking)}
        </AppText>
      </View>
      <AppText variant="headlineSm" numeric>
        {amount}
      </AppText>
    </View>
  );
}

export function BookingsTab({ bookings, stays, today }: BookingsTabProps) {
  const colors = useThemeColors();
  const [filter, setFilter] = useState<Filter>("upcoming");

  if (bookings.status === "loading") return <LoadingBlock label="Loading bookings" />;
  if (bookings.status === "error") return <ErrorBlock code={bookings.code} onRetry={bookings.retry} />;

  const titles = new Map((stays.status === "ready" ? stays.data.stays : []).map((stay) => [stay.id, stay.title ?? "Stay"]));
  const all = bookings.data.bookings;
  // Upcoming first-come first (soonest stay on top); past, the most recent stay on top.
  const shown =
    filter === "upcoming"
      ? all.filter((b) => isUpcomingBooking(b, today)).sort((a, b) => a.checkIn.localeCompare(b.checkIn))
      : all.filter((b) => !isUpcomingBooking(b, today)).sort((a, b) => b.checkIn.localeCompare(a.checkIn));
  const hidesNames = all.length > 0 && all.every((b) => b.guestFirstName === null);

  return (
    <View className="gap-3">
      <View className="flex-row gap-2">
        <FilterChip label="Upcoming" isActive={filter === "upcoming"} onPress={() => setFilter("upcoming")} />
        <FilterChip label="Past" isActive={filter === "past"} onPress={() => setFilter("past")} />
      </View>
      {shown.length === 0 ? (
        <EmptyBlock
          title={filter === "upcoming" ? "No upcoming bookings" : "No past bookings"}
          body={filter === "upcoming" ? "New bookings for your stays show up here." : "Finished stays show up here."}
        />
      ) : (
        <View className="overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest">
          {shown.map((booking, index) => (
            <Fragment key={booking.id}>
              {index > 0 ? <View className="mx-4 h-px bg-outline-variant" /> : null}
              <BookingLine booking={booking} stayTitle={titles.get(booking.propertyId) ?? "Stay"} />
            </Fragment>
          ))}
        </View>
      )}
      <View className="flex-row gap-2.5 rounded-2xl bg-tertiary-fixed px-3.5 py-3">
        <Ionicons name="information-circle-outline" size={20} color={colors.onTertiaryFixedVariant} />
        <AppText variant="bodySm" className="flex-1 text-on-tertiary-fixed-variant">
          {hidesNames ? "Guest names show only if your role can see guests. " : ""}Emails and payment details are never shown.
        </AppText>
      </View>
    </View>
  );
}
