/** First payment must land within 90 days of signup. */
export const REFERRAL_REWARD_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

/** Credit waits until the first payment has stood for 14 days. */
export const REFERRAL_REWARD_HOLD_MS = 14 * 24 * 60 * 60 * 1000;

/** One month of the public Solo or Family price, in euro cents. */
export function referralMonthCreditCents(
  planId: string | null | undefined,
): number | null {
  if (planId === "saas_pro") return 1299;
  if (planId === "saas_family") return 1799;
  return null;
}

export function referralFirstPaymentInWindow(
  signedUpAt: Date,
  paidAt: Date,
): boolean {
  const delta = paidAt.getTime() - signedUpAt.getTime();
  return (
    Number.isFinite(delta) && delta >= 0 && delta <= REFERRAL_REWARD_WINDOW_MS
  );
}

export function referralRewardHoldEnds(paidAt: Date): Date {
  return new Date(paidAt.getTime() + REFERRAL_REWARD_HOLD_MS);
}

export type ReferralRewardSideDecision = "wait" | "hold" | "grant" | "done";

/** Whether this side of one attribution can take its month right now. */
export function referralRewardSideDecision(input: {
  now: Date;
  paidAt: Date | null;
  skipped: boolean;
  grantedAt: Date | null;
  /** Free or Solo trial: the invoice credit waits for a subscription. */
  pendingPlan: boolean;
}): ReferralRewardSideDecision {
  if (input.skipped || !input.paidAt) return "wait";
  if (input.grantedAt) return "done";
  if (input.now.getTime() < referralRewardHoldEnds(input.paidAt).getTime()) {
    return "hold";
  }
  if (input.pendingPlan) return "hold";
  return "grant";
}
