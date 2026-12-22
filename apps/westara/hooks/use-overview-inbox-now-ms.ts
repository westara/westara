"use client";

import { useSyncExternalStore } from "react";

const INBOX_DAY_TICK_MS = 60_000;

// useSyncExternalStore needs a stable snapshot between store changes;
// returning Date.now() directly re-renders forever.
let cachedNowMs: number | null = null;

export function getOverviewInboxNowSnapshot(): number {
  if (cachedNowMs === null) cachedNowMs = Date.now();
  return cachedNowMs;
}

/** Refresh inbox "heute/gestern" after hydration without a mismatch. */
export function subscribeOverviewInboxNow(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  const tick = () => {
    cachedNowMs = Date.now();
    onStoreChange();
  };
  const onVisibility = () => {
    if (document.visibilityState === "visible") tick();
  };
  window.addEventListener("focus", tick);
  document.addEventListener("visibilitychange", onVisibility);
  const intervalId = window.setInterval(tick, INBOX_DAY_TICK_MS);
  return () => {
    window.removeEventListener("focus", tick);
    document.removeEventListener("visibilitychange", onVisibility);
    window.clearInterval(intervalId);
  };
}

export function useOverviewInboxNowMs(seedMs: number): number {
  return useSyncExternalStore(
    subscribeOverviewInboxNow,
    getOverviewInboxNowSnapshot,
    () => seedMs,
  );
}
