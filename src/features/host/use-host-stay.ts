import { useAuth } from "@clerk/expo";
import { useCallback, useEffect, useRef, useState } from "react";

import { posthog } from "@/config/posthog";

import { hostClient } from "./host-client";
import { blankStayForm, stayFormFromView, toStayRequest, type BuiltRequest, type StayForm, type StayFormErrors } from "./stay-form";
import type { HostCallResult, StayIssue, StayResponse, StayStatus } from "./types";

// The state one stay screen needs: the form, the stay's status, save / pause / resume, and the poll
// that runs while a save publishes. A new stay has no id until its first successful save.

const POLL_INTERVAL_MS = 4000;

export type StayPhase = "loading" | "ready" | "error" | "not-found";

export interface HostStayController {
  phase: StayPhase;
  errorCode: string | null;
  form: StayForm;
  status: StayStatus | "new";
  issues: StayIssue[];
  isLive: boolean;
  stayId: string | null;
  isSaving: boolean;
  isPausing: boolean;
  saveError: string | null;
  editForm: (patch: Partial<StayForm>) => void;
  save: () => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  retry: () => void;
}

function toStatus(result: StayResponse): { status: StayStatus; issues: StayIssue[]; isLive: boolean } {
  return { status: result.status, issues: result.issues, isLive: result.isLive };
}

function eventsForSave(status: StayStatus, isNew: boolean): string | null {
  if (status === "live") return isNew ? "host_stay_created" : "host_stay_published";
  if (!isNew) return "host_stay_edited";
  return null;
}

// `id` is null for the new-stay screen.
export function useHostStay(id: string | null): HostStayController {
  const { getToken } = useAuth();
  const token = useCallback(() => getToken({ skipCache: true }), [getToken]);

  const [phase, setPhase] = useState<StayPhase>(id ? "loading" : "ready");
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [form, setForm] = useState<StayForm>(blankStayForm);
  const [status, setStatus] = useState<StayStatus | "new">("new");
  const [issues, setIssues] = useState<StayIssue[]>([]);
  const [isLive, setIsLive] = useState(false);
  const [stayId, setStayId] = useState<string | null>(id);
  const [isSaving, setIsSaving] = useState(false);
  const [isPausing, setIsPausing] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  // Load one stay for editing. The form is filled once; later polls only refresh status.
  useEffect(() => {
    if (!id) return;
    let active = true;
    hostClient.getStay(token, id).then((result) => {
      if (!active) return;
      if (!result.ok) {
        setPhase(result.code === "not_found" ? "not-found" : "error");
        setErrorCode(result.code);
        return;
      }
      setForm(stayFormFromView(result.data.stay));
      const next = toStatus(result.data);
      setStatus(next.status);
      setIssues(next.issues);
      setIsLive(next.isLive);
      setStayId(result.data.stay.id);
      setPhase("ready");
    });
    return () => {
      active = false;
    };
    // `attempt` re-runs the load when the host taps "Try again".
  }, [id, token, attempt]);

  // Poll while the stay is publishing; stop once it settles.
  useEffect(() => {
    stopPolling();
    if (status !== "publishing" || !stayId) return;
    pollRef.current = setInterval(() => {
      hostClient.getStay(token, stayId).then((result) => {
        if (!result.ok) return;
        const next = toStatus(result.data);
        setStatus(next.status);
        setIssues(next.issues);
        setIsLive(next.isLive);
      });
    }, POLL_INTERVAL_MS);
    return stopPolling;
  }, [status, stayId, token, stopPolling]);

  const applyResult = useCallback((result: HostCallResult<StayResponse>, isNew: boolean) => {
    if (!result.ok) {
      setSaveError(result.code === "network" ? "Check your connection and try again." : "We couldn't save this. Try again.");
      return false;
    }
    setForm(stayFormFromView(result.data.stay));
    const next = toStatus(result.data);
    setStatus(next.status);
    setIssues(next.issues);
    setIsLive(next.isLive);
    setStayId(result.data.stay.id);
    const event = eventsForSave(next.status, isNew);
    if (event) posthog?.capture(event);
    return true;
  }, []);

  const save = useCallback(async () => {
    setSaveError(null);
    const built = toStayRequest(form);
    if (!built.ok) {
      setSaveError(firstError(built.errors));
      return;
    }
    setIsSaving(true);
    try {
      const body = built.request as unknown as Record<string, unknown>;
      const result = stayId ? await hostClient.updateStay(token, stayId, body) : await hostClient.createStay(token, body);
      applyResult(result, !stayId);
    } finally {
      setIsSaving(false);
    }
  }, [applyResult, form, stayId, token]);

  const pause = useCallback(async () => {
    if (!stayId) return;
    setSaveError(null);
    setIsPausing(true);
    try {
      const result = await hostClient.pauseStay(token, stayId);
      if (applyResult(result, false)) posthog?.capture("host_stay_paused");
    } finally {
      setIsPausing(false);
    }
  }, [applyResult, stayId, token]);

  const resume = useCallback(async () => {
    if (!stayId) return;
    setSaveError(null);
    setIsSaving(true);
    try {
      const result = await hostClient.resumeStay(token, stayId);
      applyResult(result, false);
    } finally {
      setIsSaving(false);
    }
  }, [applyResult, stayId, token]);

  const editForm = useCallback((patch: Partial<StayForm>) => {
    setForm((current) => ({ ...current, ...patch }));
    setSaveError(null);
  }, []);

  const retry = useCallback(() => {
    setErrorCode(null);
    setPhase("loading");
    setAttempt((n) => n + 1);
  }, []);

  return {
    phase,
    errorCode,
    form,
    status,
    issues,
    isLive,
    stayId,
    isSaving,
    isPausing,
    saveError,
    editForm,
    save,
    pause,
    resume,
    retry,
  };
}

function firstError(errors: StayFormErrors): string {
  const first = Object.values(errors)[0];
  return first ?? "Check the fields and try again.";
}

/** The request shape, exported for tests and the upload helper. */
export type { BuiltRequest };
