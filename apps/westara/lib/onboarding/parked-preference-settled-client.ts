"use client";

import { PARKED_PREFERENCE_SETTLED_EVENT } from "@/lib/onboarding/preference-wizard-shared";

let lastSettledBaseCurrency: string | null = null;
const listeners = new Set<() => void>();

/**
 * Record the browser-detected base currency once parked first-run completes
 * (or falls back on error) and notify listeners in this tab.
 */
export function notifyParkedPreferenceSettled(baseCurrency: string): void {
  const normalized = baseCurrency.trim().toUpperCase();
  if (normalized) {
    lastSettledBaseCurrency = normalized;
  }
  for (const listener of listeners) {
    listener();
  }
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(PARKED_PREFERENCE_SETTLED_EVENT, {
      detail: { baseCurrency: normalized || baseCurrency },
    }),
  );
}

/** Read the already-settled currency if settlement ran before a listener mounted. */
export function readParkedPreferenceSettledCurrency(): string | null {
  return lastSettledBaseCurrency;
}

/** Subscribe to parked preference settlement updates for `useSyncExternalStore`. */
export function subscribeParkedPreferenceSettled(
  listener: () => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
