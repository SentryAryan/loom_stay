import { useAuth } from "@clerk/expo";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { hostClient, type GetFreshToken } from "./host-client";
import type { HostBooking, HostCallResult, HostStayListItem } from "./types";

export type HostResource<T> =
  | { status: "loading"; data: null; code: null }
  | { status: "error"; data: null; code: string }
  | { status: "ready"; data: T; code: null };

const LOADING = { status: "loading", data: null, code: null } as const;

// One read of a host list, repeated each time the screen comes into view and whenever the active
// company changes. Every result is stored with the company it was read for, and a result for any
// other company is never shown: after a switch the lists read "loading" until the new company's
// answer arrives, so one company's rows never appear under another's name.
function useHostResource<T>(
  orgId: string | null | undefined,
  read: (getToken: GetFreshToken) => Promise<HostCallResult<T>>,
): HostResource<T> & { retry: () => void } {
  const { getToken } = useAuth();
  const [stored, setStored] = useState<{ orgId: string; resource: HostResource<T> } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!orgId) return;
      let active = true;
      void read(() => getToken({ skipCache: true })).then((result) => {
        if (!active) return;
        setStored({
          orgId,
          resource: result.ok ? { status: "ready", data: result.data, code: null } : { status: "error", data: null, code: result.code },
        });
      });
      return () => {
        active = false;
      };
      // `attempt` re-runs the read when the host taps "Try again".
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [getToken, orgId, attempt]),
  );

  const retry = useCallback(() => {
    setStored(null);
    setAttempt((n) => n + 1);
  }, []);

  const resource = stored !== null && stored.orgId === orgId ? stored.resource : LOADING;
  return { ...resource, retry };
}

export function useHostStays(orgId: string | null | undefined) {
  return useHostResource<{ stays: HostStayListItem[] }>(orgId, hostClient.stays);
}

export function useHostBookings(orgId: string | null | undefined) {
  return useHostResource<{ bookings: HostBooking[] }>(orgId, hostClient.bookings);
}
