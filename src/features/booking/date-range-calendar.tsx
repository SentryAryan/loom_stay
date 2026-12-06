import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { AppText } from "@/components/app-text";
import { useThemeColors } from "@/theme";

import { formatMonthTitle, formatShortDate, monthGrid, type Selection } from "./calendar-model";
import { parseIsoDate } from "./rules";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const MONTHS_AHEAD = 12;

interface DateRangeCalendarProps {
  selection: Selection;
  blocked: ReadonlySet<string>;
  today: string;
  onTapDay: (date: string) => void;
}

function describe(date: string, state: string[]): string {
  return [formatShortDate(date), ...state].join(", ");
}

// One month at a time, with previous and next buttons (works the same with a mouse and a finger).
// Which taps do anything is decided in calendar-model.ts; this only draws the days.
export function DateRangeCalendar({ selection, blocked, today, onTapDay }: DateRangeCalendarProps) {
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
    <View className="gap-md rounded-2xl bg-surface-container-lowest p-md">
      <View className="flex-row items-center justify-between">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          disabled={offset === 0}
          onPress={() => setOffset((n) => n - 1)}
          className={`size-11 items-center justify-center rounded-full bg-surface-container active:opacity-70 ${offset === 0 ? "opacity-30" : ""}`}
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
          className={`size-11 items-center justify-center rounded-full bg-surface-container active:opacity-70 ${offset >= MONTHS_AHEAD ? "opacity-30" : ""}`}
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

      <View className="gap-1">
        {weeks.map((week, w) => (
          <View key={w} className="flex-row">
            {week.map((date, d) => {
              if (!date) return <View key={d} className="h-11 flex-1" />;
              const isPast = date < today;
              const isTaken = blocked.has(date);
              const isCheckOut = checkOut !== null && date === checkOut;
              const isEdge = date === checkIn || isCheckOut;
              const isBetween = checkIn !== null && checkOut !== null && date > checkIn && date < checkOut;
              const labels = [
                date === checkIn ? "check-in" : "",
                date === checkOut ? "check-out" : "",
                isBetween ? "in your stay" : "",
                isTaken && !isEdge ? "not available" : "",
                isPast ? "in the past" : "",
              ].filter(Boolean);
              // Check-in is filled; check-out is only outlined, because that day is not a night you pay for.
              const cell = isCheckOut
                ? "rounded-full border-2 border-primary-container"
                : isEdge
                  ? "bg-primary-container rounded-full"
                  : isBetween
                  ? "bg-primary-fixed"
                  : "";
              const text = isCheckOut ? "text-on-surface" : isEdge ? "text-on-primary-container" : isBetween ? "text-on-primary-fixed" : isTaken ? "text-outline line-through" : "text-on-surface";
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

      <AppText variant="labelSm" className="text-on-surface-variant">
        Filled day: check-in. Outlined day: check-out. You leave that morning, so it is not counted as a night.
      </AppText>
    </View>
  );
}
