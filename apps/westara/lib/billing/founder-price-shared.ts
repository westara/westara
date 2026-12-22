/**
 * Founder price (AGB Ziffer 6 Abs. 3). Solo or Family bookings up to and
 * including 31.12.2026 keep the monthly and yearly prices shown for that plan
 * at booking while the subscription runs without a break. A same-plan switch
 * between month and year keeps it. A plan change, the end of the
 * subscription, or a transfer ends it.
 *
 * Pure rules only: no Stripe client, no DB. Callers load the data.
 */
import {
  addPeriodDays,
  BTCPAY_DEFAULT_GRACE_DAYS,
} from "@captain/billing-shared/btcpay-shared";
import { FOUNDER_PRICE_CLOSES_AT } from "@captain/marketing-shared/phase2/founder-price";

export { FOUNDER_PRICE_CLOSES_AT };

export type FounderInterval = "month" | "year";

/** Stripe subscription metadata keys. "" deletes a key on update. */
export const FOUNDER_METADATA = {
  planId: "founder_plan_id",
  monthPriceId: "founder_price_month",
  yearPriceId: "founder_price_year",
  bookedAt: "founder_booked_at",
  ended: "founder_price_ended",
} as const;

export function isFounderBookingTime(at: Date | number): boolean {
  const ms = typeof at === "number" ? at : at.getTime();
  return Number.isFinite(ms) && ms <= FOUNDER_PRICE_CLOSES_AT;
}

export function asFounderInterval(
  value: string | null | undefined,
): FounderInterval | null {
  return value === "month" || value === "year" ? value : null;
}

/**
 * Metadata for a new Stripe checkout. Records the catalog ids shown for the
 * plan at booking. Empty once the founder window has closed.
 * `bookedAt` is the calendar day only, so a double submit inside the
 * idempotency window still sends identical params.
 */
export function founderCheckoutMetadata(input: {
  planId: string;
  monthPriceId: string | null;
  yearPriceId: string | null;
  now: Date;
}): Record<string, string> {
  if (!isFounderBookingTime(input.now)) return {};
  const month = input.monthPriceId?.trim() ?? "";
  const year = input.yearPriceId?.trim() ?? "";
  return {
    [FOUNDER_METADATA.planId]: input.planId,
    ...(month ? { [FOUNDER_METADATA.monthPriceId]: month } : {}),
    ...(year ? { [FOUNDER_METADATA.yearPriceId]: year } : {}),
    [FOUNDER_METADATA.bookedAt]: input.now.toISOString().slice(0, 10),
  };
}

/** Metadata written on a plan change: the founder price ends for good. */
export function founderEndedMetadata(
  reason: "plan_change",
): Record<string, string> {
  return {
    [FOUNDER_METADATA.planId]: "",
    [FOUNDER_METADATA.monthPriceId]: "",
    [FOUNDER_METADATA.yearPriceId]: "",
    [FOUNDER_METADATA.bookedAt]: "",
    [FOUNDER_METADATA.ended]: reason,
  };
}

export type StripeFounderState =
  | {
      founder: false;
      reason: "ended" | "booked_after_cutoff" | "no_start_date" | "other_plan";
    }
  | {
      founder: true;
      planId: string;
      stamped: boolean;
      monthPriceId: string | null;
      yearPriceId: string | null;
    };

function metaValue(
  metadata: Record<string, string> | null | undefined,
  key: string,
): string {
  return metadata?.[key]?.trim() ?? "";
}

/**
 * Founder status of a live Stripe subscription.
 *
 * - `founder_price_ended` set (plan change) → not a founder.
 * - Booked (subscription `start_date`) after the cutoff → not a founder. The
 *   contract is concluded when checkout completes, so a session opened
 *   before the cutoff but paid after it does not count.
 * - Stamped: the stamp must name the current plan.
 * - Unstamped (booked before this shipped): founder on the current plan.
 *   Only the current interval is known for sure: the item's price.
 */
export function readStripeFounderState(input: {
  metadata: Record<string, string> | null | undefined;
  startDateSec: number | null | undefined;
  currentPlanId: string;
  currentInterval: FounderInterval | null;
  currentPriceId: string | null;
}): StripeFounderState {
  if (metaValue(input.metadata, FOUNDER_METADATA.ended)) {
    return { founder: false, reason: "ended" };
  }
  if (input.startDateSec == null || !Number.isFinite(input.startDateSec)) {
    return { founder: false, reason: "no_start_date" };
  }
  if (!isFounderBookingTime(input.startDateSec * 1000)) {
    return { founder: false, reason: "booked_after_cutoff" };
  }
  const stampedPlan = metaValue(input.metadata, FOUNDER_METADATA.planId);
  if (stampedPlan && stampedPlan !== input.currentPlanId) {
    return { founder: false, reason: "other_plan" };
  }
  const current = input.currentPriceId?.trim() || null;
  const stampedMonth =
    metaValue(input.metadata, FOUNDER_METADATA.monthPriceId) || null;
  const stampedYear =
    metaValue(input.metadata, FOUNDER_METADATA.yearPriceId) || null;
  return {
    founder: true,
    planId: input.currentPlanId,
    stamped: Boolean(stampedPlan),
    monthPriceId:
      stampedMonth ?? (input.currentInterval === "month" ? current : null),
    yearPriceId:
      stampedYear ?? (input.currentInterval === "year" ? current : null),
  };
}

export type FounderChangeDecision =
  /** Not a founder, or a plan change: use the list price. */
  | { kind: "list"; metadata: Record<string, string> }
  /** Founder: this price id, plus metadata to keep the founder ids. */
  | { kind: "founder"; priceId: string; metadata: Record<string, string> }
  /** Founder switching interval with no stored id for the target interval. */
  | { kind: "derive"; targetInterval: FounderInterval };

/**
 * Which price an in-app change on a live Stripe subscription charges.
 * Same plan, same interval: a founder keeps the current item price.
 * Same plan, other interval: the founder id for that interval.
 * Plan change: list price, and the founder price ends.
 */
export function decideStripeFounderChange(input: {
  state: StripeFounderState;
  currentPlanId: string;
  targetPlanId: string;
  currentInterval: FounderInterval | null;
  requestedInterval: FounderInterval | undefined;
  currentPriceId: string | null;
}): FounderChangeDecision {
  if (input.currentPlanId !== input.targetPlanId) {
    return { kind: "list", metadata: founderEndedMetadata("plan_change") };
  }
  const { state } = input;
  if (!state.founder || !input.currentInterval) {
    return { kind: "list", metadata: {} };
  }
  const targetInterval = input.requestedInterval ?? input.currentInterval;
  const current = input.currentPriceId?.trim() || null;
  const stored =
    targetInterval === input.currentInterval && current
      ? current
      : targetInterval === "month"
        ? state.monthPriceId
        : state.yearPriceId;
  if (!stored) {
    return { kind: "derive", targetInterval };
  }
  return {
    kind: "founder",
    priceId: stored,
    metadata: founderKeepMetadata({
      planId: state.planId,
      monthPriceId: targetInterval === "month" ? stored : state.monthPriceId,
      yearPriceId: targetInterval === "year" ? stored : state.yearPriceId,
    }),
  };
}

/** Write the founder ids we know, so they survive later list price changes. */
export function founderKeepMetadata(input: {
  planId: string;
  monthPriceId: string | null;
  yearPriceId: string | null;
}): Record<string, string> {
  return {
    [FOUNDER_METADATA.planId]: input.planId,
    ...(input.monthPriceId
      ? { [FOUNDER_METADATA.monthPriceId]: input.monthPriceId }
      : {}),
    ...(input.yearPriceId
      ? { [FOUNDER_METADATA.yearPriceId]: input.yearPriceId }
      : {}),
  };
}

/**
 * An unstamped founder switches to an interval we hold no id for. The current
 * catalog id is the founder id only if that Stripe price already existed by
 * the cutoff: Stripe prices never change amount, and a list price change
 * after the window creates a new price. A newer catalog price returns null,
 * and the caller refuses the switch instead of charging the higher price.
 */
export function founderIdFromCatalogPrice(input: {
  catalogPriceId: string;
  catalogPriceCreatedSec: number | null | undefined;
}): string | null {
  const created = input.catalogPriceCreatedSec;
  if (created == null || !Number.isFinite(created)) return null;
  return isFounderBookingTime(created * 1000) ? input.catalogPriceId : null;
}

// ── BTCPay ────────────────────────────────────────────────────────────────

export type SettledBtcpayInvoice = {
  planId: string;
  kind: string;
  amountCents: number;
  settledAt: Date;
  periodEnd: Date | null;
};

export type BtcpayFounderRun =
  | {
      founder: false;
      reason:
        | "no_invoices"
        | "other_plan"
        | "lapsed"
        | "plan_change"
        | "booked_after_cutoff";
    }
  | { founder: true; bookedAmountCents: number; bookedAt: Date };

/**
 * Founder status of a BTCPay household from its settled invoices.
 *
 * The current run is the newest chain of settled invoices on `planId` where
 * each payment settled before the previous period expired (period end plus
 * past-due grace plus expiry grace, as in the expire pass). A gap ends the
 * run (the household fell to the free plan). A paid past-due renewal is not
 * a break. If the run follows an invoice for another plan without a gap, it
 * started with a plan change: no founder price. Otherwise the run is a
 * founder run when its first payment settled by the cutoff, and the booked
 * amount is that first invoice's amount.
 */
export function resolveBtcpayFounderRun(input: {
  invoices: readonly SettledBtcpayInvoice[];
  planId: string;
  now: Date;
  graceDays?: number;
}): BtcpayFounderRun {
  const grace = input.graceDays ?? BTCPAY_DEFAULT_GRACE_DAYS;
  const ordered = input.invoices
    .slice()
    .sort((a, b) => b.settledAt.getTime() - a.settledAt.getTime());
  const latest = ordered[0];
  if (!latest) return { founder: false, reason: "no_invoices" };
  if (latest.planId !== input.planId) {
    return { founder: false, reason: "other_plan" };
  }
  if (!coversUntil(latest, input.now, grace)) {
    return { founder: false, reason: "lapsed" };
  }

  let start = latest;
  for (const older of ordered.slice(1)) {
    if (!coversUntil(older, start.settledAt, grace)) break;
    if (older.planId !== input.planId) {
      return { founder: false, reason: "plan_change" };
    }
    start = older;
  }
  if (start.kind === "plan_change") {
    return { founder: false, reason: "plan_change" };
  }
  if (!isFounderBookingTime(start.settledAt)) {
    return { founder: false, reason: "booked_after_cutoff" };
  }
  return {
    founder: true,
    bookedAmountCents: start.amountCents,
    bookedAt: start.settledAt,
  };
}

/** The invoice's period, with both grace windows, still runs at `at`. */
function coversUntil(
  invoice: SettledBtcpayInvoice,
  at: Date,
  graceDays: number,
): boolean {
  if (!invoice.periodEnd) return false;
  const expireAt = addPeriodDays(invoice.periodEnd, graceDays * 2);
  return at.getTime() < expireAt.getTime();
}

/**
 * Amount for a BTCPay renewal. A founder pays the booked amount; a later
 * list price cut is passed on (AGB Ziffer 6: price reductions apply).
 */
export function btcpayRenewalAmountCents(input: {
  listAmountCents: number;
  run: BtcpayFounderRun;
}): number {
  if (!input.run.founder) return input.listAmountCents;
  const booked = input.run.bookedAmountCents;
  // A stored amount that cannot be charged is a data error, not a price.
  if (!Number.isInteger(booked) || booked <= 0) return input.listAmountCents;
  return Math.min(booked, input.listAmountCents);
}
