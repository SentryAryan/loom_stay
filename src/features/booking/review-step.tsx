import { View } from "react-native";

import { AppText } from "@/components/app-text";

import { formatMoney, formatShortDate } from "./calendar-model";
import type { QuoteResponse } from "./types";

interface ReviewStepProps {
  title: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  quote: QuoteResponse;
  notice: string | null;
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <View className="flex-row items-baseline justify-between gap-md">
      <AppText variant={strong ? "headlineSm" : "bodyMd"} className={`flex-1 ${strong ? "" : "text-on-surface-variant"}`}>
        {label}
      </AppText>
      <AppText variant={strong ? "headlineSm" : "bodyMd"} numeric>
        {value}
      </AppText>
    </View>
  );
}

export function ReviewStep({ title, checkIn, checkOut, guests, quote, notice }: ReviewStepProps) {
  const { breakdown, charge } = quote;
  const converted = charge.currency !== "USD";

  return (
    <View className="gap-lg">
      <AppText variant="headlineMd" accessibilityRole="header">
        Review your booking
      </AppText>

      <View className="gap-sm rounded-2xl bg-surface-container-lowest p-md">
        <AppText variant="headlineSm" numberOfLines={2}>
          {title}
        </AppText>
        <AppText variant="bodyMd" className="text-on-surface-variant">
          {formatShortDate(checkIn)} to {formatShortDate(checkOut)} · {guests} {guests === 1 ? "guest" : "guests"}
        </AppText>
      </View>

      <View className="gap-md rounded-2xl bg-surface-container-lowest p-md">
        <Row
          label={`${formatMoney(breakdown.nightlyMinor, "USD")} x ${breakdown.nights} ${breakdown.nights === 1 ? "night" : "nights"}`}
          value={formatMoney(breakdown.subtotalMinor, "USD")}
        />
        {breakdown.cleaningMinor > 0 ? <Row label="Cleaning fee" value={formatMoney(breakdown.cleaningMinor, "USD")} /> : null}
        <View className="h-px bg-outline-variant" />
        <Row label="Total" value={formatMoney(breakdown.totalMinor, "USD")} strong />
        {converted ? (
          <View className="gap-1">
            <Row label="You pay" value={formatMoney(charge.amountMinor, charge.currency)} strong />
            <AppText variant="bodySm" className="text-on-surface-variant">
              Charged in {charge.currency} at a fixed rate. Test mode: no real money moves.
            </AppText>
          </View>
        ) : null}
      </View>

      {notice ? (
        <AppText variant="bodyMd" accessibilityLiveRegion="polite" className="text-error">
          {notice}
        </AppText>
      ) : null}
    </View>
  );
}
