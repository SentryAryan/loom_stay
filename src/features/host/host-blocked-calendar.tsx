import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

import { formatMonthTitle, formatShortDate, monthGrid, type Selection } from "../booking/calendar-model";
import { parseIsoDate } from "../booking/rules";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const MONTHS_AHEAD = 12;

interface HostBlockedCalendarProps {
  selection: Selection;
  /** Nights that block a host tap: booked nights and the stay's own existing blocks. */
  blocked: ReadonlySet<string>;
  /** Booked nights (drawn with the tertiary tint); a subset of `blocked`. */
  booked: ReadonlySet<string>;
  today: string;
  onTapDay: (date: string) => void;
}

function describe(date: string, state: string[]): string {
  return [formatShortDate(date), ...state].join(", ");
}

// The blocked-dates month grid. Sunday-first, like the booking calendar (`monthGrid`); the design's
// Monday-first order is not required. Which taps do anything is decided by `applyTap` upstream.
export function HostBlockedCalendar({ selection, blocked, booked, today, onTapDay }: HostBlockedCalendarProps) {
  const colors = useThemeColors();
  const start = parseIsoDate(today) ?? 0;
  const startDate = new Date(start * 86_400_000);
  const [offset, setOffset] = useState(0);
  const first = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + offset, 1));
  const year = first.getUTCFullYear();
  const month0 = first.getUTCMonth();
  const weeks = monthGrid(year, month0);
  const { checkIn, checkOut } = selection;

  return (
    <View className="gap-3 rounded-2xl bg-surface-container-lowest p-4">
      <View className="flex-row items-center justify-between">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          disabled={offset === 0}
          onPress={() => setOffset((n) => n - 1)}
          className={`h-11 w-11 items-center justify-center rounded-full bg-surface-container active:opacity-70 ${offset === 0 ? "opacity-30" : ""}`}
        >
          <Ionicons name="chevron-back" size={20} color={colors.onSurface} />
        </Pressable>
        <AppText variant="headlineSm" accessibilityRole="header" accessibilityLiveRegion="polite">
          {formatMonthTitle(year, month0)}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next month"
          disabled={offset >= MONTHS_AHEAD}
          onPress={() => setOffset((n) => n + 1)}
          className={`h-11 w-11 items-center justify-center rounded-full bg-surface-container active:opacity-70 ${offset >= MONTHS_AHEAD ? "opacity-30" : ""}`}
        >
          <Ionicons name="chevron-forward" size={20} color={colors.onSurface} />
        </Pressable>
      </View>

      <View aria-hidden className="flex-row">
        {WEEKDAYS.map((day, i) => (
          <View key={i} className="flex-1 items-center">
            <AppText variant="labelSm" className="text-on-surface-variant">
              {day}
            </AppText>
          </View>
        ))}
      </View>

      <View className="gap-0.5">
        {weeks.map((week, w) => (
          <View key={w} className="flex-row">
            {week.map((date, d) => {
              if (!date) return <View key={d} className="h-11 flex-1" />;
              const isPast = date < today;
              const isBooked = booked.has(date);
              const isBlocked = blocked.has(date) && !isBooked;
              const isCheckOut = checkOut !== null && date === checkOut;
              const isEdge = date === checkIn || isCheckOut;
              const isBetween = checkIn !== null && checkOut !== null && date > checkIn && date < checkOut;
              const labels = [
                date === checkIn ? "check-in" : "",
                date === checkOut ? "check-out" : "",
                isBetween ? "in your selection" : "",
                isBooked ? "booked" : isBlocked ? "blocked" : "",
                isPast ? "in the past" : "",
              ].filter(Boolean);
              const cell = isCheckOut
                ? "rounded-full border-2 border-primary-container"
                : isEdge
                  ? "rounded-full bg-primary-container"
                  : isBetween
                    ? "bg-primary-fixed"
                    : isBooked
                      ? "rounded bg-tertiary-fixed"
                      : isBlocked
                        ? "rounded bg-surface-container-high"
                        : "";
              const text = isCheckOut
                ? "text-on-surface"
                : isEdge
                  ? "text-on-primary-container"
                  : isBetween
                    ? "text-on-primary-fixed"
                    : isBooked
                      ? "text-on-tertiary-fixed"
                      : isBlocked
                        ? "text-on-surface-variant line-through"
                        : "text-on-surface";
              return (
                <View key={d} className="h-11 flex-1 p-px">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={describe(date, labels)}
                    accessibilityState={{ selected: isEdge, disabled: isPast }}
                    disabled={isPast}
                    onPress={() => onTapDay(date)}
                    className={`flex-1 items-center justify-center active:opacity-70 ${cell} ${isPast ? "opacity-30" : ""}`}
                  >
                    <AppText variant="bodyMd" numeric className={text}>
                      {Number(date.slice(8))}
                    </AppText>
                  </Pressable>
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}
