import "server-only";

import { forwardStructuredAnalyticsEvent } from "@/lib/analytics/structured-events";
import { logger } from "@/lib/logger";
import type { OnboardingFunnelStep } from "@/lib/onboarding/onboarding-funnel-analytics-shared";
import type { OnboardingIntent } from "@/lib/onboarding/onboarding-intent-shared";

/**
 * Structured onboarding analytics (logs + optional PostHog forward).
 *
 * Funnel events:
 * - `onboarding.step_completed` — client advances a wizard step
 * - `onboarding.abandoned` — client leaves before launch
 * - `onboarding.complete` — server finishes setup
 * - `onboarding.activation.real_data` — first real import/account/actual/logbook
 *
 * Sample-data events removed with Beispieldaten seed path.
 */

export type OnboardingAnalyticsEvent =
  | "onboarding.complete"
  | "onboarding.skipped"
  | "onboarding.step_completed"
  | "onboarding.abandoned"
  | "onboarding.activation.real_data";

type OnboardingAnalyticsPayload = {
  userId: string;
  intent?: OnboardingIntent;
  captainFocus?: string;
  portfolioChoice?: string;
  portfolioMode?: string;
  step?: OnboardingFunnelStep;
  durationMs?: number;
  totalDurationMs?: number;
  hasPartner?: boolean;
  source?: "import" | "account" | "budget_actual" | "logbook";
  exploreFirst?: boolean;
};

/** Structured activation/retention signals — ready for PostHog or warehouse ingest. */
export function logOnboardingAnalytics(
  event: OnboardingAnalyticsEvent,
  payload: OnboardingAnalyticsPayload,
): void {
  const props = {
    userId: payload.userId,
    intent: payload.intent,
    captainFocus: payload.captainFocus,
    portfolioChoice: payload.portfolioChoice,
    portfolioMode: payload.portfolioMode ?? payload.portfolioChoice,
    step: payload.step,
    durationMs: payload.durationMs,
    totalDurationMs: payload.totalDurationMs,
    hasPartner: payload.hasPartner,
    source: payload.source,
    exploreFirst: payload.exploreFirst,
    cohort: payload.source ? "real_data" : undefined,
  };
  logger.info(event, props);
  forwardStructuredAnalyticsEvent(event, props);
}
