import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/analytics/structured-events", () => ({
  forwardStructuredAnalyticsEvent: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn() },
}));

import { forwardStructuredAnalyticsEvent } from "@/lib/analytics/structured-events";
import { logger } from "@/lib/logger";
import { logOnboardingAnalytics } from "@/lib/onboarding/onboarding-analytics";

describe("logOnboardingAnalytics", () => {
  beforeEach(() => {
    vi.mocked(logger.info).mockClear();
    vi.mocked(forwardStructuredAnalyticsEvent).mockClear();
  });

  it("emits step_completed with funnel fields", () => {
    logOnboardingAnalytics("onboarding.step_completed", {
      userId: "user-1",
      step: "focus",
      captainFocus: "unified",
      portfolioChoice: "import",
      durationMs: 920,
    });

    expect(logger.info).toHaveBeenCalledWith(
      "onboarding.step_completed",
      expect.objectContaining({
        userId: "user-1",
        step: "focus",
        captainFocus: "unified",
        portfolioChoice: "import",
        portfolioMode: "import",
        durationMs: 920,
      }),
    );
    expect(forwardStructuredAnalyticsEvent).toHaveBeenCalledWith(
      "onboarding.step_completed",
      expect.objectContaining({ step: "focus" }),
    );
  });

  it("emits complete with partner and duration metadata", () => {
    logOnboardingAnalytics("onboarding.complete", {
      userId: "user-2",
      captainFocus: "unified",
      portfolioChoice: "import",
      hasPartner: true,
      totalDurationMs: 48_000,
    });

    expect(logger.info).toHaveBeenCalledWith(
      "onboarding.complete",
      expect.objectContaining({
        hasPartner: true,
        totalDurationMs: 48_000,
        portfolioMode: "import",
      }),
    );
  });

  it("emits abandoned with total duration", () => {
    logOnboardingAnalytics("onboarding.abandoned", {
      userId: "user-3",
      step: "portfolio",
      totalDurationMs: 15_000,
    });

    expect(logger.info).toHaveBeenCalledWith(
      "onboarding.abandoned",
      expect.objectContaining({
        step: "portfolio",
        totalDurationMs: 15_000,
      }),
    );
  });
});
