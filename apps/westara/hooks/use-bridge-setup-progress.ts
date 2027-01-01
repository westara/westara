"use client";

import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import {
  type ActivationChecklistModel,
  type ActivationFeatureAccess,
  buildActivationChecklist,
  DEFAULT_ACTIVATION_FEATURE_ACCESS,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  bindActivationServerFlags,
  bindActivationServerSkips,
  getActivationClientState,
  getActivationServerState,
  peekActivationSkipGeneration,
  subscribeActivationChecklist,
} from "@/lib/captain/bridge/bridge-activation-client-shared";
import {
  DEFAULT_GETTING_STARTED_CHROME_DAYS,
  shouldShowSetupChrome,
} from "@/lib/captain/bridge/setup-chrome-shared";
import {
  BRIDGE_SETUP_PROGRESS_QUERY_KEY,
  BRIDGE_SETUP_PROGRESS_SESSION_KEY,
  canCommitSetupProgressSession,
  clearBridgeSetupProgressClientCache,
  peekSetupProgressWriteGeneration,
} from "@/lib/captain/bridge/setup-progress-query-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import type { FamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding-shared";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

export type BridgeSetupProgressPayload = {
  snapshot: FamilyWealthOnboardingSnapshot;
  focus: CaptainFocus;
  features?: ActivationFeatureAccess;
  /** Ops reopen — force-show Overview Einrichten. */
  forceSetup?: boolean;
  /** Dismiss and finish, stored on the captain. */
  setup?: {
    dismissed: boolean;
    completionSeen: boolean;
    cardSeen: boolean;
    reopenCount: number;
    ctaSteps: string[];
    coreCompletedAt: string | null;
    /** Steps put off with „Später“. Null until this captain stored any. */
    skippedSteps?: string[] | null;
  };
  /** Added here, not sent: which „Später“ writes this answer can know of. */
  skipGeneration?: number;
  chrome?: {
    windowDays: number;
    anchorAt: string | null;
  };
};

export const bridgeSetupProgressQueryKey = BRIDGE_SETUP_PROGRESS_QUERY_KEY;

export { clearBridgeSetupProgressClientCache };

function readSetupProgressSessionCache(): BridgeSetupProgressPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(BRIDGE_SETUP_PROGRESS_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BridgeSetupProgressPayload;
    if (!parsed?.snapshot) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeSetupProgressSessionCache(data: BridgeSetupProgressPayload) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(
      BRIDGE_SETUP_PROGRESS_SESSION_KEY,
      JSON.stringify(data),
    );
  } catch {
    // ignore quota / private mode
  }
}

/**
 * Session-only forceSetup patch for non-hook call sites.
 * Prefer {@link useBridgeSetupProgress}'s `clearForceSetupOptimistic`, which
 * updates React Query **and** session (RQ wins over session fallback).
 */
export function patchBridgeSetupProgressForceSetupOff(): void {
  if (typeof window === "undefined") return;
  try {
    const raw = sessionStorage.getItem(BRIDGE_SETUP_PROGRESS_SESSION_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as BridgeSetupProgressPayload;
    if (!parsed?.snapshot) return;
    writeSetupProgressSessionCache({ ...parsed, forceSetup: false });
  } catch {
    // ignore
  }
}

async function fetchSetupProgress({
  signal,
}: {
  signal?: AbortSignal;
}): Promise<BridgeSetupProgressPayload> {
  const startedAt = peekSetupProgressWriteGeneration();
  const skipGeneration = peekActivationSkipGeneration();
  const res = await fetch("/api/bridge/setup-progress", {
    credentials: "same-origin",
    signal,
  });
  if (!res.ok) {
    throw new Error("setup-progress failed");
  }
  const data: BridgeSetupProgressPayload = {
    ...((await res.json()) as BridgeSetupProgressPayload),
    skipGeneration,
  };
  if (canCommitSetupProgressSession(startedAt, signal)) {
    writeSetupProgressSessionCache(data);
  }
  return data;
}

/**
 * True only after hydration. getServerSnapshot stays false so the first client
 * paint matches SSR (no sessionStorage). Reading session during that paint made
 * CaptainBarGettingStarted appear while SSR had null → sibling action buttons
 * (search) mismatched and threw a hydration error.
 */
function useIsClientSurface(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/**
 * In-app Getting started progress for sidebar / shell chrome.
 * Merges server snapshot with client skip/dismiss flags + Marketing Ops window.
 * Keeps last successful payload (RQ + session) so header ring re-entry survives
 * transient /api/bridge/setup-progress failures after Schließen.
 */
export function useBridgeSetupProgress(enabled: boolean) {
  const queryClient = useQueryClient();
  const { focus: providerFocus } = useCaptainFocus();
  const isClientSurface = useIsClientSurface();
  const clientState = useSyncExternalStore(
    subscribeActivationChecklist,
    getActivationClientState,
    getActivationServerState,
  );

  const query = useQuery({
    queryKey: bridgeSetupProgressQueryKey,
    queryFn: fetchSetupProgress,
    enabled,
    staleTime: 30_000,
    gcTime: 30 * 60_000,
    refetchOnWindowFocus: true,
    retry: 2,
    /** Keep prior successful data while refetching / across key identity. */
    placeholderData: keepPreviousData,
  });

  // Session covers remount when RQ memory was GC'd; RQ keeps last success on
  // refetch error without this. Only after hydration (see useIsClientSurface).
  const sessionFallback = useMemo(
    () => (isClientSurface ? readSetupProgressSessionCache() : null),
    [isClientSurface],
  );
  const payload = query.data ?? sessionFallback;

  useEffect(() => {
    const setup = payload?.setup;
    if (!setup) return;
    bindActivationServerFlags({
      loaded: true,
      dismissed: setup.dismissed,
      completionSeen: setup.completionSeen,
    });
  }, [payload?.setup]);

  // From a fetched answer only: the session copy may be older than a skip.
  const fetchedSkips = query.data?.setup?.skippedSteps;
  const fetchedSkipGeneration = query.data?.skipGeneration;
  useEffect(() => {
    if (fetchedSkipGeneration === undefined) return;
    bindActivationServerSkips(fetchedSkips, fetchedSkipGeneration);
  }, [fetchedSkips, fetchedSkipGeneration]);

  const features: ActivationFeatureAccess = useMemo(
    () => ({
      ...DEFAULT_ACTIVATION_FEATURE_ACCESS,
      ...payload?.features,
    }),
    [payload?.features],
  );

  const model: ActivationChecklistModel | null = useMemo(() => {
    if (!payload?.snapshot) return null;
    const focus = providerFocus ?? payload.focus;
    return buildActivationChecklist({
      snapshot: payload.snapshot,
      focus,
      skipped: clientState.skipped,
      confirmedHouseholdName: clientState.confirmedHouseholdName,
      features,
    });
  }, [
    clientState.confirmedHouseholdName,
    clientState.skipped,
    features,
    providerFocus,
    payload,
  ]);

  const showNav = useMemo(() => {
    if (!model) return false;
    return shouldShowSetupChrome({
      allResolved: model.allResolved,
      windowDays:
        payload?.chrome?.windowDays ?? DEFAULT_GETTING_STARTED_CHROME_DAYS,
      anchorAt: payload?.chrome?.anchorAt ?? null,
    });
  }, [model, payload?.chrome?.anchorAt, payload?.chrome?.windowDays]);

  /**
   * Optimistically clear forceSetup in RQ + session before API/refetch completes.
   * Without this, `query.data` still has forceSetup:true and session patch alone
   * is ignored (`payload = query.data ?? sessionFallback`).
   */
  const clearForceSetupOptimistic = useCallback(() => {
    queryClient.setQueryData<BridgeSetupProgressPayload>(
      bridgeSetupProgressQueryKey,
      (old) => (old ? { ...old, forceSetup: false } : old),
    );
    patchBridgeSetupProgressForceSetupOff();
  }, [queryClient]);

  return {
    ...query,
    data: payload ?? query.data,
    model,
    features,
    forceSetup: Boolean(payload?.forceSetup),
    showNav,
    clientState,
    clearForceSetupOptimistic,
    /** Refetch after Ops force-clear so forceSetup does not stick in RQ cache. */
    invalidate: () => query.refetch(),
  };
}
