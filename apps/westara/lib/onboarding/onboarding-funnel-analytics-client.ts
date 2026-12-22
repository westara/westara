"use client";

import type { OnboardingFunnelClientPayload } from "@/lib/onboarding/onboarding-funnel-analytics-shared";
import {
  type AnalyticsDeliverOptions,
  deliverOnboardingAnalyticsWithRetry,
  enqueueOnboardingAnalyticsEvent,
} from "@/lib/onboarding/onboarding-funnel-analytics-transport-shared";

/**
 * Onboarding funnel analytics client transport.
 *
 * - **Normal events** (`step_completed`): POST with up to 3 retries (400ms exponential backoff).
 * - **Offline**: failed or offline events sit in a small in-memory queue (max 20) and flush on `online`.
 * - **Tab close** (`abandoned`): `navigator.sendBeacon` first, then `fetch` with `keepalive` — no async retry.
 * - **Production**: failures are silent; development logs warnings to the console.
 */
let pendingQueue: OnboardingFunnelClientPayload[] = [];
let onlineListenerRegistered = false;
let flushInFlight = false;

function logDev(message: string, detail?: unknown) {
  if (process.env.NODE_ENV === "development") {
    console.warn(`[onboarding-analytics] ${message}`, detail ?? "");
  }
}

function browserTransportDeps() {
  return {
    fetch: globalThis.fetch.bind(globalThis),
    sendBeacon:
      typeof navigator !== "undefined" && "sendBeacon" in navigator
        ? navigator.sendBeacon.bind(navigator)
        : undefined,
    isOnline: () =>
      typeof navigator === "undefined" || navigator.onLine !== false,
    schedule: (fn: () => void, delayMs: number) => {
      window.setTimeout(fn, delayMs);
    },
    logDev,
  };
}

function enqueuePayload(payload: OnboardingFunnelClientPayload) {
  pendingQueue = enqueueOnboardingAnalyticsEvent(pendingQueue, payload);
}

function flushPendingQueue() {
  if (flushInFlight || pendingQueue.length === 0) return;
  flushInFlight = true;

  const batch = [...pendingQueue];
  pendingQueue = [];
  const deps = browserTransportDeps();

  for (const payload of batch) {
    deliverOnboardingAnalyticsWithRetry(
      payload,
      deps,
      undefined,
      0,
      enqueuePayload,
    );
  }

  flushInFlight = false;
}

function ensureOnlineListener() {
  if (typeof window === "undefined" || onlineListenerRegistered) return;
  onlineListenerRegistered = true;
  window.addEventListener("online", () => {
    void flushPendingQueue();
  });
}

/** Fire-and-forget funnel event — never blocks UX or surfaces errors. */
export function trackOnboardingFunnelEvent(
  payload: OnboardingFunnelClientPayload,
  options?: AnalyticsDeliverOptions & { keepalive?: boolean },
): void {
  ensureOnlineListener();

  const deliverOptions: AnalyticsDeliverOptions = {
    keepalive:
      options?.keepalive ??
      options?.unload ??
      payload.event === "onboarding.abandoned",
    unload: options?.unload ?? payload.event === "onboarding.abandoned",
  };

  deliverOnboardingAnalyticsWithRetry(
    payload,
    browserTransportDeps(),
    deliverOptions,
    0,
    enqueuePayload,
  );
}
