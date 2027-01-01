/**
 * Client-safe onboarding funnel analytics — types, timers, and payload builders.
 *
 * Server ingest: `logOnboardingAnalytics` in `onboarding-analytics.ts` via
 * `POST /api/onboarding/analytics` (step/abandon) and `onboarding.complete` on finish.
 *
 * Events:
 * - `onboarding.step_completed` — user advances after validation (`step`, `durationMs`, focus/portfolio)
 * - `onboarding.abandoned` — best-effort on tab close (`step`, `totalDurationMs`)
 * - `onboarding.complete` — server-only when setup succeeds (`hasPartner`, `totalDurationMs`, focus, portfolio)
 */

import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import type {
  OnboardingPortfolioChoice,
  OnboardingStep,
} from "@/lib/onboarding/onboarding-shared";

export const ONBOARDING_FUNNEL_STEPS = [
  "profile",
  "focus",
  "portfolio",
  "household",
  /** AI question on the calm first screens. Funnel only, never a stored step. */
  "assistant",
  "complete",
] as const satisfies readonly (OnboardingStep | "assistant")[];

export type OnboardingFunnelStep = (typeof ONBOARDING_FUNNEL_STEPS)[number];

export type OnboardingFunnelAnalyticsEvent =
  | "onboarding.step_completed"
  | "onboarding.abandoned";

export type OnboardingStepCompletedPayload = {
  event: "onboarding.step_completed";
  step: OnboardingFunnelStep;
  captainFocus?: CaptainFocus;
  portfolioChoice?: OnboardingPortfolioChoice;
  durationMs?: number;
};

export type OnboardingAbandonedPayload = {
  event: "onboarding.abandoned";
  step: OnboardingFunnelStep;
  captainFocus?: CaptainFocus;
  portfolioChoice?: OnboardingPortfolioChoice;
  totalDurationMs?: number;
};

export type OnboardingFunnelClientPayload =
  | OnboardingStepCompletedPayload
  | OnboardingAbandonedPayload;

export type OnboardingFunnelTimer = {
  resetStep: () => void;
  stepDurationMs: () => number;
  totalDurationMs: () => number;
};

export function createOnboardingFunnelTimer(
  now: () => number = () => Date.now(),
): OnboardingFunnelTimer {
  const funnelStartedAt = now();
  let stepStartedAt = funnelStartedAt;

  return {
    resetStep() {
      stepStartedAt = now();
    },
    stepDurationMs() {
      return Math.max(0, Math.round(now() - stepStartedAt));
    },
    totalDurationMs() {
      return Math.max(0, Math.round(now() - funnelStartedAt));
    },
  };
}

export function buildStepCompletedPayload(input: {
  step: OnboardingFunnelStep;
  captainFocus?: CaptainFocus;
  portfolioChoice?: OnboardingPortfolioChoice;
  durationMs?: number;
}): OnboardingStepCompletedPayload {
  return {
    event: "onboarding.step_completed",
    step: input.step,
    captainFocus: input.captainFocus,
    portfolioChoice: input.portfolioChoice,
    durationMs: input.durationMs,
  };
}

export function buildAbandonedPayload(input: {
  step: OnboardingFunnelStep;
  captainFocus?: CaptainFocus;
  portfolioChoice?: OnboardingPortfolioChoice;
  totalDurationMs?: number;
}): OnboardingAbandonedPayload {
  return {
    event: "onboarding.abandoned",
    step: input.step,
    captainFocus: input.captainFocus,
    portfolioChoice: input.portfolioChoice,
    totalDurationMs: input.totalDurationMs,
  };
}

export function isOnboardingFunnelClientPayload(
  value: unknown,
): value is OnboardingFunnelClientPayload {
  if (!value || typeof value !== "object") return false;
  const event = (value as { event?: unknown }).event;
  if (
    event !== "onboarding.step_completed" &&
    event !== "onboarding.abandoned"
  ) {
    return false;
  }
  const step = (value as { step?: unknown }).step;
  return (
    typeof step === "string" &&
    (ONBOARDING_FUNNEL_STEPS as readonly string[]).includes(step)
  );
}
