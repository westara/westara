import { isSaasSubscriptionPlan } from "@/lib/billing/subscription-sync-shared";

/** Unix seconds from a Stripe invoice. `paid_at` wins; `created` is the fallback. */
export type StripePaidInvoiceClock = {
  amountPaidCents: number | null | undefined;
  paidAtSeconds: number | null | undefined;
  createdSeconds: number | null | undefined;
};

export type FirstPaidCycleLine = {
  /** True for the subscription's service line, not a one-off invoice item. */
  subscriptionLine: boolean;
  periodStartSeconds: number | null | undefined;
  /** Stripe proration. Not the first full service period. */
  proration?: boolean;
};

/**
 * Cycle starts that can prove the first paid invoice after a trial.
 * Subscription line `period.start` is the service period being billed.
 * Proration lines are skipped, so a mid-cycle credit or debit cannot
 * prove that period even when its start equals `trial_end`.
 * When any line is present, `invoice.period_start` is ignored: on the
 * following renewal that field equals the previous cycle start, which is
 * `trial_end`, so it would stamp a renewal.
 * With no lines on the event, `invoice.period_start` is the only period.
 */
export function firstPaidCycleStartSeconds(input: {
  invoicePeriodStartSeconds: number | null | undefined;
  lines: readonly FirstPaidCycleLine[];
}): number[] {
  if (input.lines.length > 0) {
    const starts: number[] = [];
    for (const line of input.lines) {
      if (!line.subscriptionLine || line.proration) continue;
      const start = line.periodStartSeconds;
      if (typeof start === "number" && Number.isFinite(start)) {
        starts.push(start);
      }
    }
    return starts;
  }
  const periodStart = input.invoicePeriodStartSeconds;
  if (typeof periodStart === "number" && Number.isFinite(periodStart)) {
    return [periodStart];
  }
  return [];
}

/**
 * True only for the subscription's first paid SaaS invoice.
 * `subscription_create` with `amount_paid > 0`, or a `subscription_cycle`
 * or `subscription_update` whose cycle start equals `trial_end`.
 * Cycle starts are non-proration subscription lines (see
 * `firstPaidCycleStartSeconds`). Renewals, pure prorations, manual
 * invoices, and zero-amount invoices are not.
 */
export function isProvableFirstPaidSaasInvoice(input: {
  billingReason: string | null | undefined;
  amountPaidCents: number | null | undefined;
  cycleStartSeconds: readonly number[];
  trialEndSeconds: number | null | undefined;
}): boolean {
  const amount = input.amountPaidCents ?? 0;
  if (!Number.isFinite(amount) || amount <= 0) return false;
  if (input.billingReason === "subscription_create") return true;
  if (
    input.billingReason !== "subscription_cycle" &&
    input.billingReason !== "subscription_update"
  ) {
    return false;
  }
  const trialEnd = input.trialEndSeconds;
  if (typeof trialEnd !== "number" || !Number.isFinite(trialEnd)) return false;
  return input.cycleStartSeconds.some((start) => start === trialEnd);
}

/**
 * Timestamp of one successful SaaS card payment.
 * A zero-amount invoice (trial start) is not a payment.
 * Stripe sends seconds. Null when there is no positive paid clock.
 */
export function saasInvoiceFirstPaidAt(
  invoice: StripePaidInvoiceClock,
): Date | null {
  const amount = invoice.amountPaidCents ?? 0;
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const paidAt = invoice.paidAtSeconds;
  const seconds =
    typeof paidAt === "number" && Number.isFinite(paidAt) && paidAt > 0
      ? paidAt
      : invoice.createdSeconds;
  if (
    typeof seconds !== "number" ||
    !Number.isFinite(seconds) ||
    seconds <= 0
  ) {
    return null;
  }
  return new Date(seconds * 1000);
}

/**
 * True only when `first_paid_at` is still empty and the household is on
 * Solo or Family. A stored timestamp is never replaced.
 */
export function shouldStampFirstPaidAt(input: {
  existingFirstPaidAt: Date | string | null | undefined;
  planId: string | null | undefined;
  paidAt: Date | null;
}): boolean {
  if (!input.paidAt || Number.isNaN(input.paidAt.getTime())) return false;
  if (!isSaasSubscriptionPlan(input.planId)) return false;
  if (input.existingFirstPaidAt == null) return true;
  if (typeof input.existingFirstPaidAt === "string") {
    return input.existingFirstPaidAt.trim() === "";
  }
  return Number.isNaN(input.existingFirstPaidAt.getTime());
}
