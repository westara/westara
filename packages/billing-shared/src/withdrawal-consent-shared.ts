/**
 * EU/EEA consumer withdrawal — early performance of digital content/services
 * under § 356 Abs. 5 BGB (and related consumer-rights rules).
 *
 * Paid SaaS checkout must record two affirmative acts before performance
 * begins within the 14-day window:
 * 1) express request to begin early, and
 * 2) acknowledgement that the withdrawal right is lost once performance begins.
 * UI may collect them in one combined control; storage and Stripe metadata
 * still set both flags.
 *
 * Pure module — no React/Next/DB. Server routes validate; UI collects.
 */

export type WithdrawalEarlyPerformanceConsent = {
  /** Consumer expressly requests that digital performance begin before the withdrawal period ends. */
  requestEarlyPerformance: boolean;
  /** Consumer acknowledges that the right of withdrawal is lost once performance has begun. */
  acknowledgeLossOfWithdrawal: boolean;
};

/** Stripe / audit metadata keys (short; keep under Stripe metadata limits). */
export const WITHDRAWAL_CONSENT_METADATA = {
  requestEarly: "wd_request_early_perf",
  acknowledgeLoss: "wd_ack_loss_of_right",
  consentedAt: "wd_consented_at",
  version: "wd_consent_version",
} as const;

/** Bump when consent wording or legal basis changes materially. */
export const WITHDRAWAL_CONSENT_VERSION = "2026-08-12-v3";

export function hasValidWithdrawalEarlyPerformanceConsent(
  input: WithdrawalEarlyPerformanceConsent | null | undefined,
): boolean {
  return (
    input?.requestEarlyPerformance === true &&
    input?.acknowledgeLossOfWithdrawal === true
  );
}

/** Metadata map for Stripe Checkout Session / subscription data. */
export function withdrawalConsentToStripeMetadata(
  input: WithdrawalEarlyPerformanceConsent,
  consentedAtIso: string = new Date().toISOString(),
): Record<string, string> {
  if (!hasValidWithdrawalEarlyPerformanceConsent(input)) {
    return {};
  }
  return {
    [WITHDRAWAL_CONSENT_METADATA.requestEarly]: "true",
    [WITHDRAWAL_CONSENT_METADATA.acknowledgeLoss]: "true",
    [WITHDRAWAL_CONSENT_METADATA.consentedAt]: consentedAtIso,
    [WITHDRAWAL_CONSENT_METADATA.version]: WITHDRAWAL_CONSENT_VERSION,
  };
}
