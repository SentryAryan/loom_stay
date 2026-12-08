import { useAuth } from "@clerk/expo";
import { useCallback, useEffect, useMemo, useState } from "react";

import { posthog } from "@/config/posthog";

import type { Selection } from "../booking/calendar-model";
import { applyTap, todayIso } from "../booking/calendar-model";

import {
  blocksForStay,
  describeBlockSubmit,
  nightSet,
  nightsCount,
  selectionSummary,
  type BlockSubmitError,
} from "./blocked-dates-model";
import { hostClient } from "./host-client";
import type { HostBlock, HostBooking, StayStatus } from "./types";

// The state the blocked-dates screen needs: the stay's title, its existing blocks, the booked nights
// drawn in the calendar, the selection, and adding or removing a block (with the 409 conflicts).

export type BlockPhase = "loading" | "ready" | "error" | "not-found";

interface BlocksData {
  title: string;
  status: StayStatus;
  blocks: HostBlock[];
  booked: { checkIn: string; checkOut: string }[];
}

export interface HostBlocksController {
  phase: BlockPhase;
  errorCode: string | null;
  title: string;
  status: StayStatus | null;
  blocks: HostBlock[];
  selection: Selection;
  /** Nights a host tap cannot start on: booked nights and the stay's own blocks. */
  blocked: ReadonlySet<string>;
  /** Booked nights only, drawn with the tertiary tint. */
  booked: ReadonlySet<string>;
  today: string;
  isSaving: boolean;
  isRemoving: boolean;
  removeError: string | null;
  conflict: BlockSubmitError | null;
  onTapDay: (date: string) => void;
  addBlock: () => Promise<void>;
  removeBlock: (blockId: string) => Promise<void>;
  retry: () => void;
}

export function useHostBlocks(stayId: string): HostBlocksController {
  const { getToken } = useAuth();
  const token = useCallback(() => getToken({ skipCache: true }), [getToken]);

  const [phase, setPhase] = useState<BlockPhase>("loading");
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [data, setData] = useState<BlocksData | null>(null);
  const [selection, setSelection] = useState<Selection>({ checkIn: null, checkOut: null });
  const [isSaving, setIsSaving] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<BlockSubmitError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const today = useMemo(() => todayIso(), []);

  const apply = useCallback(
    (
      stay: Awaited<ReturnType<typeof hostClient.getStay>>,
      blocks: Awaited<ReturnType<typeof hostClient.listBlocks>>,
      bookings: Awaited<ReturnType<typeof hostClient.bookings>>,
    ) => {
      if (!stay.ok) {
        setPhase(stay.code === "not_found" ? "not-found" : "error");
        setErrorCode(stay.code);
        return;
      }
      if (!blocks.ok) {
        setPhase("error");
        setErrorCode(blocks.code);
        return;
      }
      const stayBookings: HostBooking[] = bookings.ok ? bookings.data.bookings : [];
      setData({
        title: stay.data.stay.title ?? "Your stay",
        status: stay.data.status,
        blocks: blocks.data.blocks,
        booked: blocksForStay(stayBookings, stayId),
      });
      setPhase("ready");
    },
    [stayId],
  );

  const load = useCallback(
    () =>
      Promise.all([
        hostClient.getStay(token, stayId),
        hostClient.listBlocks(token, stayId),
        hostClient.bookings(token),
      ]).then(([stay, blocks, bookings]) => apply(stay, blocks, bookings)),
    [apply, stayId, token],
  );

  useEffect(() => {
    void load();
    // `attempt` re-runs the load when the host taps "Try again".
  }, [load, attempt]);

  const blocked = useMemo(() => {
    const booked = nightSet(data?.booked ?? []);
    const own = nightSet(data?.blocks ?? []);
    return new Set<string>([...booked, ...own]);
  }, [data]);

  const booked = useMemo(() => nightSet(data?.booked ?? []), [data]);

  const onTapDay = useCallback(
    (date: string) => {
      setConflict(null);
      setSelection((current) => applyTap(current, date, { today, blocked }));
    },
    [blocked, today],
  );

  const addBlock = useCallback(async () => {
    const summary = selectionSummary(selection);
    if (!summary || !selection.checkIn || !selection.checkOut) return;
    setConflict(null);
    setRemoveError(null);
    setIsSaving(true);
    try {
      const result = await hostClient.addBlock(token, stayId, { checkIn: selection.checkIn, checkOut: selection.checkOut });
      if (!result.ok) {
        setConflict(describeBlockSubmit(result.code, result.conflicts));
        return;
      }
      const added = result.data;
      if ("block" in added) {
        setData((current) => (current ? { ...current, blocks: [...current.blocks, added.block] } : current));
      }
      setSelection({ checkIn: null, checkOut: null });
      posthog?.capture("host_block_added", { nights: summary.nights });
    } finally {
      setIsSaving(false);
    }
  }, [selection, stayId, token]);

  const removeBlock = useCallback(
    async (blockId: string) => {
      setConflict(null);
      setRemoveError(null);
      setIsRemoving(true);
      try {
        const result = await hostClient.removeBlock(token, stayId, blockId);
        if (!result.ok) {
          setRemoveError(result.code === "network" ? "Check your connection and try again." : "We couldn't remove that block. Try again.");
          return;
        }
        setData((current) => (current ? { ...current, blocks: current.blocks.filter((block) => block.id !== blockId) } : current));
      } finally {
        setIsRemoving(false);
      }
    },
    [stayId, token],
  );

  const retry = useCallback(() => {
    setErrorCode(null);
    setPhase("loading");
    setAttempt((n) => n + 1);
  }, []);

  return {
    phase,
    errorCode,
    title: data?.title ?? "Blocked dates",
    status: data?.status ?? null,
    blocks: data?.blocks ?? [],
    selection,
    blocked,
    booked,
    today,
    isSaving,
    isRemoving,
    removeError,
    conflict,
    onTapDay,
    addBlock,
    removeBlock,
    retry,
  };
}

/** The nights in the current selection, for the "Block N nights" button and summary card. */
export function selectedNights(selection: Selection): number {
  return nightsCount(selection);
}
