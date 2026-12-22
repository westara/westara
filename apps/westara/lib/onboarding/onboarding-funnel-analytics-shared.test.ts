import { describe, expect, it } from "vitest";

import {
  buildAbandonedPayload,
  buildStepCompletedPayload,
  createOnboardingFunnelTimer,
  isOnboardingFunnelClientPayload,
} from "@/lib/onboarding/onboarding-funnel-analytics-shared";

describe("createOnboardingFunnelTimer", () => {
  it("tracks step and total duration", () => {
    let now = 1_000;
    const timer = createOnboardingFunnelTimer(() => now);

    expect(timer.stepDurationMs()).toBe(0);
    expect(timer.totalDurationMs()).toBe(0);

    now += 400;
    expect(timer.stepDurationMs()).toBe(400);

    timer.resetStep();
    now += 150;
    expect(timer.stepDurationMs()).toBe(150);
    expect(timer.totalDurationMs()).toBe(550);
  });
});

describe("onboarding funnel payloads", () => {
  it("builds step completed payload", () => {
    expect(
      buildStepCompletedPayload({
        step: "focus",
        captainFocus: "unified",
        durationMs: 820,
      }),
    ).toEqual({
      event: "onboarding.step_completed",
      step: "focus",
      captainFocus: "unified",
      durationMs: 820,
    });
  });

  it("validates client payloads", () => {
    expect(
      isOnboardingFunnelClientPayload({
        event: "onboarding.abandoned",
        step: "portfolio",
      }),
    ).toBe(true);
    expect(
      isOnboardingFunnelClientPayload({
        event: "onboarding.complete",
        step: "complete",
      }),
    ).toBe(false);
  });
});

describe("buildAbandonedPayload", () => {
  it("includes total duration", () => {
    expect(
      buildAbandonedPayload({
        step: "household",
        captainFocus: "unified",
        totalDurationMs: 12_400,
      }),
    ).toEqual({
      event: "onboarding.abandoned",
      step: "household",
      captainFocus: "unified",
      totalDurationMs: 12_400,
    });
  });
});
