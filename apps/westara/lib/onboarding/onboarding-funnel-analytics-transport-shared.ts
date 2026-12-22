import type { OnboardingFunnelClientPayload } from "@/lib/onboarding/onboarding-funnel-analytics-shared";

export const ONBOARDING_ANALYTICS_ENDPOINT = "/api/onboarding/analytics";

export const ONBOARDING_ANALYTICS_MAX_QUEUE = 20;
export const ONBOARDING_ANALYTICS_MAX_RETRIES = 3;
export const ONBOARDING_ANALYTICS_BASE_RETRY_MS = 400;

export type AnalyticsDeliverOptions = {
  keepalive?: boolean;
  /** Tab close / pagehide — prefer beacon, skip async retry. */
  unload?: boolean;
};

export type AnalyticsTransportDeps = {
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  sendBeacon?: (url: string | URL, data?: BodyInit | null) => boolean;
  isOnline: () => boolean;
  schedule: (fn: () => void, delayMs: number) => void;
  logDev?: (message: string, detail?: unknown) => void;
};

export function computeAnalyticsRetryDelayMs(
  attempt: number,
  baseMs = ONBOARDING_ANALYTICS_BASE_RETRY_MS,
): number {
  return baseMs * 2 ** attempt;
}

export function serializeOnboardingAnalyticsPayload(
  payload: OnboardingFunnelClientPayload,
): string {
  return JSON.stringify(payload);
}

export function enqueueOnboardingAnalyticsEvent(
  queue: readonly OnboardingFunnelClientPayload[],
  payload: OnboardingFunnelClientPayload,
  maxSize = ONBOARDING_ANALYTICS_MAX_QUEUE,
): OnboardingFunnelClientPayload[] {
  const next = [...queue, payload];
  if (next.length <= maxSize) return next;
  return next.slice(next.length - maxSize);
}

export async function postOnboardingAnalyticsOnce(
  payload: OnboardingFunnelClientPayload,
  deps: AnalyticsTransportDeps,
  options?: Pick<AnalyticsDeliverOptions, "keepalive">,
): Promise<boolean> {
  if (!deps.isOnline()) return false;

  try {
    const response = await deps.fetch(ONBOARDING_ANALYTICS_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: serializeOnboardingAnalyticsPayload(payload),
      keepalive: options?.keepalive ?? false,
    });
    return response.ok;
  } catch (error) {
    deps.logDev?.("POST failed", error);
    return false;
  }
}

export function sendOnboardingAnalyticsBeacon(
  payload: OnboardingFunnelClientPayload,
  deps: Pick<AnalyticsTransportDeps, "sendBeacon" | "logDev">,
): boolean {
  if (!deps.sendBeacon) return false;

  try {
    const blob = new Blob([serializeOnboardingAnalyticsPayload(payload)], {
      type: "application/json",
    });
    return deps.sendBeacon(ONBOARDING_ANALYTICS_ENDPOINT, blob);
  } catch (error) {
    deps.logDev?.("sendBeacon failed", error);
    return false;
  }
}

export async function deliverOnboardingAnalyticsUnload(
  payload: OnboardingFunnelClientPayload,
  deps: AnalyticsTransportDeps,
): Promise<boolean> {
  if (sendOnboardingAnalyticsBeacon(payload, deps)) return true;
  return postOnboardingAnalyticsOnce(payload, deps, { keepalive: true });
}

export function deliverOnboardingAnalyticsWithRetry(
  payload: OnboardingFunnelClientPayload,
  deps: AnalyticsTransportDeps,
  options?: AnalyticsDeliverOptions,
  attempt = 0,
  onQueue?: (payload: OnboardingFunnelClientPayload) => void,
): void {
  if (options?.unload) {
    void deliverOnboardingAnalyticsUnload(payload, deps).then((ok) => {
      if (!ok) deps.logDev?.("unload delivery failed", payload.event);
    });
    return;
  }

  if (!deps.isOnline()) {
    onQueue?.(payload);
    return;
  }

  void postOnboardingAnalyticsOnce(payload, deps, {
    keepalive: options?.keepalive,
  }).then((ok) => {
    if (ok) return;

    const nextAttempt = attempt + 1;
    if (nextAttempt >= ONBOARDING_ANALYTICS_MAX_RETRIES) {
      deps.logDev?.("delivery failed after retries", payload.event);
      onQueue?.(payload);
      return;
    }

    deps.schedule(
      () =>
        deliverOnboardingAnalyticsWithRetry(
          payload,
          deps,
          options,
          nextAttempt,
          onQueue,
        ),
      computeAnalyticsRetryDelayMs(attempt),
    );
  });
}
