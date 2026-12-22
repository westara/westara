/**
 * Pending-cancel mapping for Stripe subscriptions (pure; Vitest-safe).
 * A customer cancel in the Stripe portal keeps the subscription `active` with
 * `cancel_at_period_end=true` (or a `cancel_at` date) until it ends. Billing
 * must show "Ends on <date>" instead of "renews" — the cancel is binding and
 * is never cleared silently (only via the explicit Resume action).
 */

export type StripeSubscriptionCancelFields = {
  status: string;
  cancel_at_period_end: boolean | null;
  cancel_at: number | null;
  items: { data: Array<{ current_period_end?: number | null }> };
};

export type SubscriptionCancelState = {
  cancelPending: boolean;
  /** ISO end date when a cancel is pending, else the next renewal date. */
  periodEnd: string | null;
};

const LIVE_STATUSES = new Set(["active", "trialing", "past_due"]);

function unixToIso(value: number | null | undefined): string | null {
  return typeof value === "number" && value > 0
    ? new Date(value * 1000).toISOString()
    : null;
}

export function resolveSubscriptionCancelState(
  subscription: StripeSubscriptionCancelFields,
): SubscriptionCancelState {
  const itemPeriodEnd = unixToIso(
    subscription.items.data[0]?.current_period_end,
  );
  const cancelAt = unixToIso(subscription.cancel_at);
  const cancelPending =
    LIVE_STATUSES.has(subscription.status) &&
    (subscription.cancel_at_period_end === true || cancelAt !== null);
  return {
    cancelPending,
    periodEnd: cancelPending ? (cancelAt ?? itemPeriodEnd) : itemPeriodEnd,
  };
}

/** Resume params: clear whichever cancel flag Stripe has set (never both). */
export function buildResumeSubscriptionParams(
  subscription: StripeSubscriptionCancelFields,
): { cancel_at_period_end: false } | { cancel_at: "" } | null {
  if (subscription.cancel_at_period_end) return { cancel_at_period_end: false };
  if (subscription.cancel_at) return { cancel_at: "" };
  return null;
}
