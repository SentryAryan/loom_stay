import { Ionicons } from "@expo/vector-icons";
import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { Button } from "@/components/button";
import { useThemeColors } from "@/theme";

import { formatMoney, formatShortDate, rangeIsComplete, todayIso, type Selection } from "./calendar-model";
import { DateRangeCalendar } from "./date-range-calendar";
import { computePrice, nightsBetween } from "./rules";

interface DatesStepProps {
  selection: Selection;
  blocked: ReadonlySet<string>;
  guests: number;
  maxGuests: number;
  minNights: number;
  nightlyPrice: number;
  cleaningFee: number;
  notice: string | null;
  availabilityFailed: boolean;
  onRetryAvailability: () => void;
  onTapDay: (date: string) => void;
  onChangeGuests: (delta: number) => void;
}

function GuestButton({ label, icon, disabled, onPress }: { label: string; icon: "remove" | "add"; disabled: boolean; onPress: () => void }) {
  const colors = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      className={`size-11 items-center justify-center rounded-full border border-outline active:opacity-70 ${disabled ? "opacity-30" : ""}`}
    >
      <Ionicons name={icon} size={20} color={colors.onSurface} />
    </Pressable>
  );
}

export function DatesStep({ selection, blocked, guests, maxGuests, minNights, nightlyPrice, cleaningFee, notice, availabilityFailed, onRetryAvailability, onTapDay, onChangeGuests }: DatesStepProps) {
  const complete = rangeIsComplete(selection);
  const nights = complete ? nightsBetween(selection.checkIn, selection.checkOut) : 0;
  const tooShort = complete && nights < minNights;
  // Only a preview from the stay's own numbers; the review step shows the server's quote.
  const estimate = complete && !tooShort ? computePrice({ nightlyPrice, cleaningFee, nights }).totalMinor : null;

  return (
    <View className="gap-lg">
      <View className="gap-sm">
        <AppText variant="headlineMd" accessibilityRole="header">
          When are you staying?
        </AppText>
        <AppText variant="bodyMd" className="text-on-surface-variant">
          {complete
            ? `${formatShortDate(selection.checkIn)} to ${formatShortDate(selection.checkOut)} · ${nights} ${nights === 1 ? "night" : "nights"}`
            : selection.checkIn
              ? "Now pick your check-out day."
              : `Pick your check-in day. Minimum stay is ${minNights} ${minNights === 1 ? "night" : "nights"}.`}
        </AppText>
      </View>

      {availabilityFailed ? (
        <View accessibilityLiveRegion="polite" className="gap-sm rounded-2xl bg-error-container p-md">
          <AppText variant="bodyMd" className="text-on-error-container">
            We couldn&apos;t load which dates are taken. You can still pick dates, and we check again before you pay.
          </AppText>
          <Button title="Try again" variant="secondary" size="sm" onPress={onRetryAvailability} />
        </View>
      ) : null}

      {notice ? (
        <AppText variant="bodyMd" accessibilityLiveRegion="polite" className="rounded-2xl bg-error-container p-md text-on-error-container">
          {notice}
        </AppText>
      ) : null}

      <DateRangeCalendar selection={selection} blocked={blocked} today={todayIso()} onTapDay={onTapDay} />

      <View className="flex-row items-center justify-between rounded-2xl bg-surface-container-lowest p-md">
        <View>
          <AppText variant="headlineSm">Guests</AppText>
          <AppText variant="bodySm" className="text-on-surface-variant">
            Up to {maxGuests}
          </AppText>
        </View>
        <View className="flex-row items-center gap-md">
          <GuestButton label="Fewer guests" icon="remove" disabled={guests <= 1} onPress={() => onChangeGuests(-1)} />
          <AppText variant="headlineSm" numeric accessibilityLiveRegion="polite" className="min-w-6 text-center">
            {guests}
          </AppText>
          <GuestButton label="More guests" icon="add" disabled={guests >= maxGuests} onPress={() => onChangeGuests(1)} />
        </View>
      </View>

      {tooShort ? (
        <AppText variant="bodyMd" accessibilityLiveRegion="polite" className="text-error">
          This stay needs at least {minNights} nights.
        </AppText>
      ) : null}
      {estimate !== null ? (
        <AppText variant="bodyMd" numeric className="text-on-surface-variant">
          Estimated total {formatMoney(estimate, "USD")}. You will see the exact price next.
        </AppText>
      ) : null}
    </View>
  );
}
