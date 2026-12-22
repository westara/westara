"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useSyncExternalStore } from "react";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import {
  trackUmamiEvent,
  UMAMI_EVENTS,
} from "@/lib/captain/analytics/umami-event-client";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import { refreshFleetPrices } from "@/lib/captain/fleet/fleet-actions";
import { captainToast } from "@/lib/captain/toast/captain-toast";

type UseFleetRefreshOptions = {
  hasFleetData?: boolean;
};

/**
 * Outcome for chrome feedback (status dot). Toasts own partial/error copy.
 * `partial` = request succeeded but one or more symbols failed.
 */
export type FleetRefreshOutcome = "success" | "partial" | "error" | "skipped";

const REFRESH_OUTCOME_FLASH_MS = 2200;

type FleetRefreshChrome = {
  refreshing: boolean;
  outcome: Extract<FleetRefreshOutcome, "success" | "partial" | "error"> | null;
};

const IDLE_CHROME: FleetRefreshChrome = {
  refreshing: false,
  outcome: null,
};

let chrome: FleetRefreshChrome = IDLE_CHROME;
let inflight = false;
let outcomeTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function emitChrome(): void {
  for (const listener of listeners) listener();
}

function subscribeFleetRefreshChrome(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setChrome(next: Partial<FleetRefreshChrome>): void {
  chrome = { ...chrome, ...next };
  emitChrome();
}

function flashOutcome(
  outcome: Extract<FleetRefreshOutcome, "success" | "partial" | "error">,
): void {
  if (outcomeTimer != null) {
    clearTimeout(outcomeTimer);
    outcomeTimer = null;
  }
  setChrome({ outcome });
  if (typeof window === "undefined") return;
  outcomeTimer = setTimeout(() => {
    outcomeTimer = null;
    setChrome({ outcome: null });
  }, REFRESH_OUTCOME_FLASH_MS);
}

export function useFleetRefreshChrome(): FleetRefreshChrome {
  const refreshing = useSyncExternalStore(
    subscribeFleetRefreshChrome,
    () => chrome.refreshing,
    () => false,
  );
  const outcome = useSyncExternalStore(
    subscribeFleetRefreshChrome,
    () => chrome.outcome,
    () => null,
  );
  return { refreshing, outcome };
}

/**
 * One runner for bar, ⌘K, and R — full success is the bar status dot only.
 * Never toast the English API dump (“Fleet refreshed — N holdings…”).
 */
export function useFleetRefresh(options: UseFleetRefreshOptions = {}) {
  const { hasFleetData = true } = options;
  const router = useRouter();
  const queryClient = useQueryClient();
  const fleetCopy = useFleetCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const { refreshing, outcome } = useFleetRefreshChrome();

  const refreshFleet = useCallback(
    async (run?: { deferOutcome?: boolean }): Promise<FleetRefreshOutcome> => {
      if (inflight) return "skipped";
      if (!hasFleetData) {
        captainToast.error(fleetCopy.refreshNoFleetTitle, {
          description: fleetCopy.refreshNoFleetDescription,
        });
        return "skipped";
      }
      // A composed book click owns the success dot until Holen settles.
      const deferOutcome = run?.deferOutcome === true;
      inflight = true;
      setChrome({ refreshing: true });
      const startedAt = performance.now();
      try {
        const result = await refreshFleetPrices(router);
        invalidateCaptainBarStats(queryClient);
        const duration_ms = Math.max(
          0,
          Math.round(performance.now() - startedAt),
        );
        const isPartial = result.symbolsFailed > 0;
        if (isPartial) {
          captainToast.warning(
            fleetCopy.toast.refreshPartial(result.symbolsFailed),
          );
          if (!deferOutcome) flashOutcome("partial");
          trackUmamiEvent(UMAMI_EVENTS.fleetPriceRefresh, {
            status: "partial",
            duration_ms,
          });
          return "partial";
        }
        if (!deferOutcome) flashOutcome("success");
        trackUmamiEvent(UMAMI_EVENTS.fleetPriceRefresh, {
          status: "success",
          duration_ms,
        });
        return "success";
      } catch (err) {
        toastCaptainError(fleetCopy.toast.refreshTitle, err, {
          fallbackMessage: fleetCopy.toast.refreshFailed,
        });
        if (!deferOutcome) flashOutcome("error");
        trackUmamiEvent(UMAMI_EVENTS.fleetPriceRefresh, {
          status: "failure",
          duration_ms: Math.max(0, Math.round(performance.now() - startedAt)),
        });
        return "error";
      } finally {
        inflight = false;
        setChrome({ refreshing: false });
      }
    },
    [fleetCopy, hasFleetData, queryClient, router, toastCaptainError],
  );

  return { refreshFleet, refreshing, outcome };
}
