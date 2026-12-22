import { describe, expect, it, vi } from "vitest";

import type { OnboardingFunnelClientPayload } from "@/lib/onboarding/onboarding-funnel-analytics-shared";
import {
  type AnalyticsTransportDeps,
  computeAnalyticsRetryDelayMs,
  deliverOnboardingAnalyticsUnload,
  deliverOnboardingAnalyticsWithRetry,
  enqueueOnboardingAnalyticsEvent,
  ONBOARDING_ANALYTICS_ENDPOINT,
  ONBOARDING_ANALYTICS_MAX_RETRIES,
  postOnboardingAnalyticsOnce,
  sendOnboardingAnalyticsBeacon,
} from "@/lib/onboarding/onboarding-funnel-analytics-transport-shared";

const stepPayload: OnboardingFunnelClientPayload = {
  event: "onboarding.step_completed",
  step: "focus",
  durationMs: 420,
};

const abandonedPayload: OnboardingFunnelClientPayload = {
  event: "onboarding.abandoned",
  step: "portfolio",
  totalDurationMs: 9_000,
};

function createDeps(overrides?: {
  fetch?: AnalyticsTransportDeps["fetch"];
  sendBeacon?: AnalyticsTransportDeps["sendBeacon"];
  isOnline?: () => boolean;
  schedule?: AnalyticsTransportDeps["schedule"];
}): AnalyticsTransportDeps {
  return {
    fetch:
      overrides?.fetch ??
      vi.fn<AnalyticsTransportDeps["fetch"]>().mockResolvedValue({
        ok: true,
      } as Response),
    sendBeacon:
      overrides?.sendBeacon ??
      vi
        .fn<NonNullable<AnalyticsTransportDeps["sendBeacon"]>>()
        .mockReturnValue(true),
    isOnline: overrides?.isOnline ?? (() => true),
    schedule: overrides?.schedule ?? vi.fn((fn: () => void) => fn()),
    logDev: vi.fn(),
  };
}

describe("computeAnalyticsRetryDelayMs", () => {
  it("uses exponential backoff", () => {
    expect(computeAnalyticsRetryDelayMs(0)).toBe(400);
    expect(computeAnalyticsRetryDelayMs(1)).toBe(800);
    expect(computeAnalyticsRetryDelayMs(2)).toBe(1_600);
  });
});

describe("enqueueOnboardingAnalyticsEvent", () => {
  it("appends and trims to max size", () => {
    const first = enqueueOnboardingAnalyticsEvent([], stepPayload, 2);
    expect(first).toHaveLength(1);

    const second = enqueueOnboardingAnalyticsEvent(first, abandonedPayload, 2);
    expect(second).toHaveLength(2);

    const third = enqueueOnboardingAnalyticsEvent(second, stepPayload, 2);
    expect(third).toEqual([abandonedPayload, stepPayload]);
  });
});

describe("postOnboardingAnalyticsOnce", () => {
  it("posts JSON to analytics endpoint", async () => {
    const fetch = vi
      .fn<AnalyticsTransportDeps["fetch"]>()
      .mockResolvedValue({ ok: true } as Response);
    const deps = createDeps({ fetch });

    await expect(
      postOnboardingAnalyticsOnce(stepPayload, deps, { keepalive: true }),
    ).resolves.toBe(true);

    expect(fetch).toHaveBeenCalledWith(
      ONBOARDING_ANALYTICS_ENDPOINT,
      expect.objectContaining({
        method: "POST",
        keepalive: true,
        body: JSON.stringify(stepPayload),
      }),
    );
  });

  it("returns false when offline", async () => {
    const fetch = vi.fn<AnalyticsTransportDeps["fetch"]>();
    const deps = createDeps({ fetch, isOnline: () => false });

    await expect(postOnboardingAnalyticsOnce(stepPayload, deps)).resolves.toBe(
      false,
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("sendOnboardingAnalyticsBeacon", () => {
  it("sends a JSON blob via beacon", () => {
    const sendBeacon = vi
      .fn<NonNullable<AnalyticsTransportDeps["sendBeacon"]>>()
      .mockReturnValue(true);
    const deps = createDeps({ sendBeacon });

    expect(sendOnboardingAnalyticsBeacon(abandonedPayload, deps)).toBe(true);
    expect(sendBeacon).toHaveBeenCalledWith(
      ONBOARDING_ANALYTICS_ENDPOINT,
      expect.any(Blob),
    );
  });
});

describe("deliverOnboardingAnalyticsUnload", () => {
  it("prefers beacon and falls back to keepalive fetch", async () => {
    const sendBeacon = vi
      .fn<NonNullable<AnalyticsTransportDeps["sendBeacon"]>>()
      .mockReturnValue(false);
    const fetch = vi
      .fn<AnalyticsTransportDeps["fetch"]>()
      .mockResolvedValue({ ok: true } as Response);
    const deps = createDeps({ sendBeacon, fetch });

    await expect(
      deliverOnboardingAnalyticsUnload(abandonedPayload, deps),
    ).resolves.toBe(true);

    expect(sendBeacon).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith(
      ONBOARDING_ANALYTICS_ENDPOINT,
      expect.objectContaining({ keepalive: true }),
    );
  });
});

describe("deliverOnboardingAnalyticsWithRetry", () => {
  it("queues when offline", () => {
    const onQueue = vi.fn();
    const deps = createDeps({ isOnline: () => false });

    deliverOnboardingAnalyticsWithRetry(
      stepPayload,
      deps,
      undefined,
      0,
      onQueue,
    );

    expect(onQueue).toHaveBeenCalledWith(stepPayload);
  });

  it("schedules retry after a failed POST", async () => {
    const fetch = vi
      .fn<AnalyticsTransportDeps["fetch"]>()
      .mockResolvedValueOnce({ ok: false } as Response)
      .mockResolvedValueOnce({ ok: true } as Response);
    let scheduled: (() => void) | undefined;
    const schedule = vi.fn<AnalyticsTransportDeps["schedule"]>((fn) => {
      scheduled = fn;
    });
    const deps = createDeps({ fetch, schedule });

    deliverOnboardingAnalyticsWithRetry(stepPayload, deps);

    await vi.waitFor(() =>
      expect(schedule).toHaveBeenCalledWith(expect.any(Function), 400),
    );

    scheduled?.();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });

  it("queues after retries are exhausted while still online", async () => {
    const fetch = vi
      .fn<AnalyticsTransportDeps["fetch"]>()
      .mockResolvedValue({ ok: false } as Response);
    const onQueue = vi.fn();
    let scheduled: (() => void) | undefined;
    const schedule = vi.fn<AnalyticsTransportDeps["schedule"]>((fn) => {
      scheduled = fn;
    });
    const deps = createDeps({ fetch, schedule });

    deliverOnboardingAnalyticsWithRetry(
      stepPayload,
      deps,
      undefined,
      0,
      onQueue,
    );

    for (
      let attempt = 0;
      attempt < ONBOARDING_ANALYTICS_MAX_RETRIES - 1;
      attempt++
    ) {
      await vi.waitFor(() => expect(schedule).toHaveBeenCalled());
      schedule.mockClear();
      scheduled?.();
    }

    await vi.waitFor(() => expect(onQueue).toHaveBeenCalledWith(stepPayload));
    expect(fetch).toHaveBeenCalledTimes(ONBOARDING_ANALYTICS_MAX_RETRIES);
    expect(deps.logDev).toHaveBeenCalledWith(
      "delivery failed after retries",
      stepPayload.event,
    );
  });

  it("uses unload delivery without retry", async () => {
    const fetch = vi.fn<AnalyticsTransportDeps["fetch"]>();
    const sendBeacon = vi
      .fn<NonNullable<AnalyticsTransportDeps["sendBeacon"]>>()
      .mockReturnValue(true);
    const schedule = vi.fn<AnalyticsTransportDeps["schedule"]>();
    const deps = createDeps({ fetch, sendBeacon, schedule });

    deliverOnboardingAnalyticsWithRetry(abandonedPayload, deps, {
      unload: true,
    });

    await vi.waitFor(() => expect(sendBeacon).toHaveBeenCalled());
    expect(schedule).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
