import { addMonthsClamped } from "@/lib/billing/contract-request-shared";

/**
 * Withdrawal refund CALCULATION for ops (never executed automatically).
 *
 * Legal NOTES (§ 357a BGB): refund = all payments received − Wertersatz.
 * Wertersatz may only be deducted if the consumer requested immediate start
 * AND the contract was concluded under the new instruction containing the
 * Nr. 3 Wertersatz information. No current consent version qualifies, so every
 * existing contract gets a full refund. The pro-rata value is still computed
 * (price of current period × days used / days in period) so ops can see it.
 */

/**
 * Withdrawal-consent versions concluded under the new instruction.
 * Empty until Legal ships the new checkbox + instruction.
 */
export const WERTERSATZ_ELIGIBLE_CONSENT_VERSIONS: readonly string[] = [];

export type ContractPaymentFact = {
  amountPaidCents: number;
  refundedCents: number;
  currency: string;
};

export type ContractRefundCalc = {
  method: "full_refund" | "minus_wertersatz";
  currency: string | null;
  totalPaidCents: number;
  proRataValueCents: number | null;
  wertersatzCents: number;
  refundCents: number;
  daysUsed: number | null;
  daysInPeriod: number | null;
  paidServiceStart: string | null;
  receivedAt: string;
  consentVersion: string | null;
  note: string;
};

const DAY_MS = 86_400_000;

export function isWertersatzEligible(consentVersion: string | null): boolean {
  return Boolean(
    consentVersion &&
      WERTERSATZ_ELIGIBLE_CONSENT_VERSIONS.includes(consentVersion),
  );
}

export function calculateWithdrawalRefund(input: {
  payments: readonly ContractPaymentFact[];
  /** Price of the current period in cents (null when unknown). */
  currentPeriodPriceCents: number | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  /** Trial end, or subscription start when no trial — trial days cost 0. */
  paidServiceStart: Date | null;
  receivedAt: Date;
  consentVersion: string | null;
}): ContractRefundCalc {
  const currency = input.payments[0]?.currency ?? null;
  const totalPaidCents = input.payments.reduce(
    (sum, p) => sum + Math.max(0, p.amountPaidCents - p.refundedCents),
    0,
  );

  let proRataValueCents: number | null = null;
  let daysUsed: number | null = null;
  let daysInPeriod: number | null = null;
  const { currentPeriodStart, currentPeriodEnd, paidServiceStart } = input;
  if (
    input.currentPeriodPriceCents !== null &&
    currentPeriodStart &&
    currentPeriodEnd &&
    currentPeriodEnd.getTime() > currentPeriodStart.getTime()
  ) {
    daysInPeriod = Math.max(
      1,
      Math.round(
        (currentPeriodEnd.getTime() - currentPeriodStart.getTime()) / DAY_MS,
      ),
    );
    const usedFrom = Math.max(
      currentPeriodStart.getTime(),
      paidServiceStart?.getTime() ?? currentPeriodStart.getTime(),
    );
    const usedMs = Math.max(0, input.receivedAt.getTime() - usedFrom);
    daysUsed = Math.min(daysInPeriod, Math.ceil(usedMs / DAY_MS));
    proRataValueCents = Math.round(
      (input.currentPeriodPriceCents * daysUsed) / daysInPeriod,
    );
  }

  const eligible = isWertersatzEligible(input.consentVersion);
  const wertersatzCents =
    eligible && proRataValueCents !== null
      ? Math.min(totalPaidCents, proRataValueCents)
      : 0;

  return {
    method: eligible ? "minus_wertersatz" : "full_refund",
    currency,
    totalPaidCents,
    proRataValueCents,
    wertersatzCents,
    refundCents: totalPaidCents - wertersatzCents,
    daysUsed,
    daysInPeriod,
    paidServiceStart: paidServiceStart?.toISOString() ?? null,
    receivedAt: input.receivedAt.toISOString(),
    consentVersion: input.consentVersion,
    note: eligible
      ? "Wertersatz deducted (§ 357a Abs. 2 BGB) — verify consent + instruction."
      : "Full refund: no consent under the new Wertersatz instruction (§ 357a Abs. 2 S. 1 Nr. 3 BGB). Refund within 14 days of receipt, same payment method.",
  };
}

// ── Yearly plans: unused full months ──

export type UnusedMonthsRefundCalc = {
  method: "unused_full_months";
  currency: string | null;
  yearlyPriceCents: number;
  monthlyShareCents: number;
  unusedFullMonths: number;
  refundCents: number;
  endAt: string;
  paidThrough: string;
  note: string;
};

/**
 * Automatic full refund of charges for periods after the confirmed contract
 * end (Legal NOTES §9.1a, L-24). One entry per refunded invoice.
 */
export type LateChargeRefundCalc = {
  method: "late_charge_refund";
  currency: string | null;
  refundCents: number;
  contractEndAt: string;
  invoices: {
    invoiceId: string;
    refundCents: number;
    currency: string;
    periodStart: string | null;
    creditNoteId: string;
    refundedAt: string;
  }[];
  note: string;
};

/** Whole months from `endAt` until `paidThrough` (period end). */
export function countUnusedFullMonths(endAt: Date, paidThrough: Date): number {
  if (paidThrough.getTime() <= endAt.getTime()) return 0;
  let months = 0;
  while (months < 12) {
    const probe = addMonthsClamped(endAt, months + 1);
    if (probe.getTime() > paidThrough.getTime()) break;
    months += 1;
  }
  return months;
}

/**
 * Yearly plan ended early (ordinary cancellation after year one, or account
 * deletion): refund unused full months at 1/12 of the yearly price each.
 * Monthly plans get nothing (returns null).
 */
export function calculateUnusedMonthsRefund(input: {
  interval: "month" | "year" | null;
  yearlyPriceCents: number | null;
  currency: string | null;
  endAt: Date;
  paidThrough: Date | null;
}): UnusedMonthsRefundCalc | null {
  if (input.interval !== "year") return null;
  if (input.yearlyPriceCents === null || !input.paidThrough) return null;
  const unusedFullMonths = countUnusedFullMonths(
    input.endAt,
    input.paidThrough,
  );
  const monthlyShareCents = Math.round(input.yearlyPriceCents / 12);
  return {
    method: "unused_full_months",
    currency: input.currency,
    yearlyPriceCents: input.yearlyPriceCents,
    monthlyShareCents,
    unusedFullMonths,
    refundCents: unusedFullMonths * monthlyShareCents,
    endAt: input.endAt.toISOString(),
    paidThrough: input.paidThrough.toISOString(),
    note: "Yearly plan: unused full months × 1/12 yearly price. Calculated only — ops executes the refund.",
  };
}
