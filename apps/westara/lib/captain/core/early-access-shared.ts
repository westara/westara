/**
 * Client-safe early-access feedback channel — no backend.
 * User-facing strings live in i18n (`earlyAccess` namespace).
 */

/** @deprecated Prefer next-intl `earlyAccess.feedbackPrompt` */
export const EARLY_ACCESS_FEEDBACK_PROMPT = "How's your first week going?";

/** @deprecated Prefer next-intl `earlyAccess.feedbackCta` */
export const EARLY_ACCESS_FEEDBACK_CTA = "Share feedback";

/** @deprecated Prefer next-intl `earlyAccess.feedbackLead` */
export const EARLY_ACCESS_FEEDBACK_LEAD =
  "Early access captain — we'd love a short note on what's clear and what's confusing.";

export const EARLY_ACCESS_FEEDBACK_MAILTO =
  "mailto:early-access@westara.io?subject=Westara%20early%20access%20feedback";

/** Override with NEXT_PUBLIC_EARLY_ACCESS_FEEDBACK_MAILTO in production. */
export function earlyAccessFeedbackHref(): string {
  const override = process.env.NEXT_PUBLIC_EARLY_ACCESS_FEEDBACK_MAILTO?.trim();
  return override && override.length > 0
    ? override
    : EARLY_ACCESS_FEEDBACK_MAILTO;
}

/** Invite-only SaaS — mailto for early access requests (login/sign-up when registration closed). */
export function earlyAccessRequestHref(): string {
  const base = earlyAccessFeedbackHref().split("?")[0];
  return `${base}?subject=Westara%20early%20access%20request`;
}
