/** Pure fingerprint helpers — safe for Vitest without auth/DB. */

import { hashAiFeedbackFingerprint } from "@/lib/captain/ai/ai-answer-feedback-shared";
import type { AiInsightScope } from "@/lib/captain/ai/ai-insights-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { DEFAULT_CAPTAIN_LOCALE } from "@/lib/i18n/config";

/** Stable locale tag in fingerprints so caches never collide across UI languages. */
export function localeFingerprintTag(
  locale: CaptainLocale = DEFAULT_CAPTAIN_LOCALE,
): string {
  return locale;
}

export function aiInsightsFeedbackFingerprint(input: {
  scope: AiInsightScope;
  year: number;
  month: number;
  locale: CaptainLocale;
  focusCategory?: string | null;
}): string {
  const focus = input.focusCategory?.trim() || "";
  const raw = [
    "insights",
    input.scope,
    input.year,
    input.month,
    localeFingerprintTag(input.locale),
    focus,
  ].join(":");
  return hashAiFeedbackFingerprint(raw);
}

/** Per insight card — stable id without storing card text. */
export function aiInsightsCardFeedbackFingerprint(
  insightsFingerprint: string,
  cardId: string,
): string {
  const id = cardId.trim().slice(0, 64);
  return hashAiFeedbackFingerprint(
    `insights-card:${insightsFingerprint}:${id}`,
  );
}
