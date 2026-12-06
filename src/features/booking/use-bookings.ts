import { useAuth } from "@clerk/expo";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { bookingClient } from "./booking-client";
import type { BookingSummary } from "./types";

export type BookingsState =
  | { status: "loading"; bookings: [] }
  | { status: "error"; bookings: [] }
  | { status: "ready"; bookings: BookingSummary[] };

// The signed-in guest's own bookings, read again each time the screen comes into view so a booking
// made a moment ago shows up without a restart.
export function useBookings(): BookingsState & { retry: () => void } {
  const { getToken } = useAuth();
  const [state, setState] = useState<BookingsState>({ status: "loading", bookings: [] });
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void bookingClient.bookings(getToken).then((result) => {
        if (!active) return;
        setState(result.ok ? { status: "ready", bookings: result.data.bookings } : { status: "error", bookings: [] });
      });
      return () => {
        active = false;
      };
      // `attempt` re-runs the read when the guest taps "Try again".
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [getToken, attempt]),
  );

  const retry = useCallback(() => {
    setState({ status: "loading", bookings: [] });
    setAttempt((n) => n + 1);
  }, []);
  return { ...state, retry };
}
