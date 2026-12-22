/**
 * Turns a referred household's first payment into one month for each side.
 * The payment is recorded at once. The month is granted 14 days later, and
 * only when that household is on a paid plan and still under the yearly cap.
 * A Stripe customer-balance credit of one month then sits on the next invoice.
 *
 * Order: reserve this side, increment the ledger, then credit Stripe. A
 * per-side `ledger_reserved_at` claim (UPDATE … WHERE IS NULL RETURNING)
 * serializes same-side retries. The ledger's own cap WHERE stops a 13th
 * month when two attributions race at remaining === 1. The Stripe credit
 * is marked immediately after Stripe accepts it and is never cleared.
 * An intent timestamp is written before the Stripe call so a lost response
 * can be reconciled after ~20 hours via balance-transaction metadata.
 * `grantedAt` is written only after the ledger step (and Stripe, when a
 * customer exists). The idempotency key stays
 * `referral-month:${attributionId}:${side}`.
 */

import "server-only";

import { and, asc, eq, isNotNull, isNull, lte, or } from "drizzle-orm";

import { getStripeClient } from "@/lib/billing/stripe-client";
import { resolveStripeAccountMode } from "@/lib/billing/stripe-mode";
import { stripeIdForMode } from "@/lib/billing/stripe-mode-ids";
import { REFERRAL_REWARD_MONTHS_PER_YEAR } from "@/lib/captain/referral/referral-reward-cap-shared";
import {
  grantReferralRewardMonth,
  readReferralRewardLedger,
} from "@/lib/captain/referral/referral-reward-ledger";
import {
  REFERRAL_REWARD_HOLD_MS,
  referralFirstPaymentInWindow,
  referralMonthCreditCents,
  referralRewardSideDecision,
} from "@/lib/captain/referral/referral-reward-settle-shared";
import { isReferralRewardsEnabled } from "@/lib/captain/referral/referral-rewards-flag";
import { withServiceDb } from "@/lib/db";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { referralAttributions } from "@/lib/db/referral-schema";
import { isSaaS } from "@/lib/deployment/mode";
import { logger } from "@/lib/logger";
import {
  reportException,
  reportWarning,
} from "@/lib/observability/report-exception";

type AttributionRow = typeof referralAttributions.$inferSelect;
type RewardSide = "referrer" | "referred";
type StampField = "granted" | "stripe" | "reserved" | "intent";

/** Sentry `route` tag for settle failures and the reserved-incomplete alert. */
const REFERRAL_SETTLE_SENTRY_ROUTE = "referral.reward_settle";

/** A throwing Sentry call must never abort a settle pass. */
function safeReportException(
  error: unknown,
  context: Parameters<typeof reportException>[1],
): void {
  try {
    reportException(error, context);
  } catch {
    /* observability is best-effort */
  }
}

function safeReportWarning(
  message: string,
  context: Parameters<typeof reportWarning>[1],
): void {
  try {
    reportWarning(message, context);
  } catch {
    /* observability is best-effort */
  }
}

/** Attributions scanned per cron pass. Same order of magnitude as signup-trial's 200. */
const REFERRAL_SETTLE_BATCH_LIMIT = 100;

/**
 * Stripe keeps idempotency keys for at least 24 hours. Reconcile on a
 * retry a bit sooner so the next daily cron does not create a second credit.
 */
export const REFERRAL_STRIPE_RECONCILE_AFTER_MS = 20 * 60 * 60 * 1000;

async function planPending(householdId: string): Promise<{
  pending: boolean;
  cents: number | null;
}> {
  const [row] = await withServiceDb((db) =>
    db
      .select({
        planId: householdBilling.planId,
        billingMode: householdBilling.billingMode,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, householdId))
      .limit(1),
  );
  return {
    pending: row?.planId === "saas_free" || row?.billingMode === "trial",
    cents: referralMonthCreditCents(row?.planId),
  };
}

async function stripeCustomerIdFor(
  householdId: string,
): Promise<string | null> {
  const mode = await resolveStripeAccountMode();
  const [row] = await withServiceDb((db) =>
    db
      .select({
        stripeCustomerId: householdBilling.stripeCustomerId,
        stripeCustomerIdSandbox: householdBilling.stripeCustomerIdSandbox,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, householdId))
      .limit(1),
  );
  return row ? stripeIdForMode(row, mode, "customer") : null;
}

async function findExistingReferralBalanceCredit(
  customerId: string,
  attributionId: string,
  side: RewardSide,
): Promise<boolean> {
  const page = await getStripeClient().customers.listBalanceTransactions(
    customerId,
    { limit: 100 },
  );
  return (page.data ?? []).some(
    (tx) =>
      tx.metadata?.attributionId === attributionId &&
      tx.metadata?.side === side,
  );
}

/**
 * Credit one month on the Stripe customer balance.
 * Returns false when there is no customer id — nothing was sent, so the
 * caller must not set the credited marker.
 * The idempotency key is part of the contract. Do not rename it.
 */
async function creditStripeMonth(
  householdId: string,
  cents: number,
  attributionId: string,
  side: RewardSide,
): Promise<boolean> {
  const customerId = await stripeCustomerIdFor(householdId);
  if (!customerId) return false;
  await getStripeClient().customers.createBalanceTransaction(
    customerId,
    {
      amount: -cents,
      currency: "eur",
      description: "Westara referral month",
      metadata: { attributionId, side },
    },
    { idempotencyKey: `referral-month:${attributionId}:${side}` },
  );
  return true;
}

function sideColumn(side: RewardSide, field: StampField) {
  switch (field) {
    case "granted":
      return side === "referrer"
        ? referralAttributions.referrerGrantedAt
        : referralAttributions.referredGrantedAt;
    case "stripe":
      return side === "referrer"
        ? referralAttributions.referrerStripeCreditedAt
        : referralAttributions.referredStripeCreditedAt;
    case "reserved":
      return side === "referrer"
        ? referralAttributions.referrerLedgerReservedAt
        : referralAttributions.referredLedgerReservedAt;
    case "intent":
      return side === "referrer"
        ? referralAttributions.referrerStripeIntentAt
        : referralAttributions.referredStripeIntentAt;
  }
}

function sideKey(
  side: RewardSide,
  field: StampField,
):
  | "referrerGrantedAt"
  | "referredGrantedAt"
  | "referrerStripeCreditedAt"
  | "referredStripeCreditedAt"
  | "referrerLedgerReservedAt"
  | "referredLedgerReservedAt"
  | "referrerStripeIntentAt"
  | "referredStripeIntentAt" {
  if (field === "granted") {
    return side === "referrer" ? "referrerGrantedAt" : "referredGrantedAt";
  }
  if (field === "stripe") {
    return side === "referrer"
      ? "referrerStripeCreditedAt"
      : "referredStripeCreditedAt";
  }
  if (field === "reserved") {
    return side === "referrer"
      ? "referrerLedgerReservedAt"
      : "referredLedgerReservedAt";
  }
  return side === "referrer"
    ? "referrerStripeIntentAt"
    : "referredStripeIntentAt";
}

function sideValue(
  row: AttributionRow,
  side: RewardSide,
  field: StampField,
): Date | null {
  return row[sideKey(side, field)] ?? null;
}

/** Set a side timestamp only while it is still null. Never clears it. */
async function stampSide(
  rowId: string,
  side: RewardSide,
  field: StampField,
  at: Date,
): Promise<void> {
  const key = sideKey(side, field);
  const column = sideColumn(side, field);
  await withServiceDb((db) =>
    db
      .update(referralAttributions)
      .set({ [key]: at })
      .where(and(eq(referralAttributions.id, rowId), isNull(column))),
  );
}

async function claimLedgerReservation(
  rowId: string,
  side: RewardSide,
  at: Date,
): Promise<boolean> {
  const key = sideKey(side, "reserved");
  const reserved = sideColumn(side, "reserved");
  const granted = sideColumn(side, "granted");
  const updated = await withServiceDb((db) =>
    db
      .update(referralAttributions)
      .set({ [key]: at })
      .where(
        and(
          eq(referralAttributions.id, rowId),
          isNull(reserved),
          isNull(granted),
        ),
      )
      .returning({ id: referralAttributions.id }),
  );
  return updated.length > 0;
}

async function clearLedgerReservation(
  rowId: string,
  side: RewardSide,
): Promise<void> {
  const key = sideKey(side, "reserved");
  const granted = sideColumn(side, "granted");
  const credited = sideColumn(side, "stripe");
  const intent = sideColumn(side, "intent");
  await withServiceDb((db) =>
    db
      .update(referralAttributions)
      .set({ [key]: null })
      .where(
        and(
          eq(referralAttributions.id, rowId),
          isNull(granted),
          isNull(credited),
          isNull(intent),
        ),
      ),
  );
}

async function yearIsFull(householdId: string, now: Date): Promise<boolean> {
  const ledger = await readReferralRewardLedger(householdId, now);
  return (
    ledger.remaining === 0 ||
    ledger.monthsGranted >= REFERRAL_REWARD_MONTHS_PER_YEAR
  );
}

/**
 * Reserved-only: the ledger step may be half-done. Needs a human, so the
 * cron skips it (the reserved-incomplete warning still fires on a manual
 * settle).
 */
function sideIsReservedOnly(row: AttributionRow, side: RewardSide): boolean {
  return (
    sideValue(row, side, "reserved") != null &&
    sideValue(row, side, "granted") == null &&
    sideValue(row, side, "intent") == null &&
    sideValue(row, side, "stripe") == null
  );
}

async function sideIsActionable(
  row: AttributionRow,
  side: RewardSide,
  now: Date,
): Promise<boolean> {
  if (sideValue(row, side, "granted")) return false;
  // Mid-flight past the ledger step: keep it due until `grantedAt`.
  if (sideValue(row, side, "intent") || sideValue(row, side, "stripe")) {
    return true;
  }
  if (sideIsReservedOnly(row, side)) return false;
  const householdId = sideHouseholdId(row, side);
  const plan = await planPending(householdId);
  if (plan.pending) return false;
  return !(await yearIsFull(householdId, now));
}

function sideHouseholdId(row: AttributionRow, side: RewardSide): string {
  return side === "referrer"
    ? row.referrerHouseholdId
    : row.referredHouseholdId;
}

function sideTarget(attributionId: string, side: RewardSide): string {
  return `${attributionId}:${side}`;
}

/** The sides of this row the cron may settle now (empty when none). */
async function actionableSides(
  row: AttributionRow,
  now: Date,
): Promise<RewardSide[]> {
  const sides: RewardSide[] = [];
  if (await sideIsActionable(row, "referrer", now)) sides.push("referrer");
  if (await sideIsActionable(row, "referred", now)) sides.push("referred");
  return sides;
}

async function creditOrReconcile(input: {
  householdId: string;
  cents: number;
  row: AttributionRow;
  side: RewardSide;
  now: Date;
  intentAt: Date | null;
}): Promise<boolean> {
  const { householdId, cents, row, side, now, intentAt } = input;
  if (
    intentAt &&
    now.getTime() - intentAt.getTime() >= REFERRAL_STRIPE_RECONCILE_AFTER_MS
  ) {
    const customerId = await stripeCustomerIdFor(householdId);
    if (
      customerId &&
      (await findExistingReferralBalanceCredit(customerId, row.id, side))
    ) {
      return true;
    }
  }
  return creditStripeMonth(householdId, cents, row.id, side);
}

async function grantSide(
  row: AttributionRow,
  side: RewardSide,
  now: Date,
): Promise<void> {
  const householdId = sideHouseholdId(row, side);
  const grantedAt = sideValue(row, side, "granted");
  const stripeCreditedAt = sideValue(row, side, "stripe");
  const reservedAt = sideValue(row, side, "reserved");
  const intentAt = sideValue(row, side, "intent");
  const plan = await planPending(householdId);
  const decision = referralRewardSideDecision({
    now,
    paidAt: row.referredPaidAt,
    skipped: row.rewardSkippedAt != null,
    grantedAt,
    pendingPlan: plan.pending,
  });
  if (decision !== "grant") return;

  if (!reservedAt) {
    if (await yearIsFull(householdId, now)) return;
    const claimed = await claimLedgerReservation(row.id, side, now);
    if (!claimed) return;
    let granted: Awaited<ReturnType<typeof grantReferralRewardMonth>>;
    try {
      granted = await grantReferralRewardMonth(householdId, now);
    } catch (error) {
      await clearLedgerReservation(row.id, side);
      throw error;
    }
    if (!granted) {
      await clearLedgerReservation(row.id, side);
      if (stripeCreditedAt) {
        logger.warn("referral.reward_cap_after_stripe", {
          attributionId: row.id,
          householdId,
          side,
        });
        await stampSide(row.id, side, "granted", now);
      }
      return;
    }
  } else if (!intentAt && !stripeCreditedAt) {
    // Reservation exists but the ledger step may not have finished.
    // Do not grant again (could double-count) and do not credit Stripe.
    logger.warn("referral.reward_reserved_incomplete", {
      attributionId: row.id,
      householdId,
      side,
    });
    // Needs a human: the ledger step may have half-finished. Never retried here.
    safeReportWarning("referral.reward_reserved_incomplete", {
      route: REFERRAL_SETTLE_SENTRY_ROUTE,
      tags: { alert: "referral.reward_reserved_incomplete", side },
      extras: { attributionId: row.id, householdId, side },
    });
    return;
  }

  if (!stripeCreditedAt && plan.cents != null) {
    if (!intentAt) {
      await stampSide(row.id, side, "intent", now);
    }
    const credited = await creditOrReconcile({
      householdId,
      cents: plan.cents,
      row,
      side,
      now,
      intentAt: intentAt ?? now,
    });
    if (credited) {
      await stampSide(row.id, side, "stripe", now);
    }
  }
  await stampSide(row.id, side, "granted", now);
}

/** Record the referred household's first payment. Missed windows are closed. */
export async function noteReferralFirstPayment(
  referredHouseholdId: string,
  paidAt: Date,
): Promise<void> {
  if (!isSaaS() || !(await isReferralRewardsEnabled())) return;
  const [row] = await withServiceDb((db) =>
    db
      .select()
      .from(referralAttributions)
      .where(eq(referralAttributions.referredHouseholdId, referredHouseholdId))
      .limit(1),
  );
  if (!row || row.referredPaidAt || row.rewardSkippedAt) return;
  if (!referralFirstPaymentInWindow(row.signedUpAt, paidAt)) {
    await withServiceDb((db) =>
      db
        .update(referralAttributions)
        .set({ rewardSkippedAt: paidAt })
        .where(
          and(
            eq(referralAttributions.id, row.id),
            isNull(referralAttributions.rewardSkippedAt),
          ),
        ),
    );
    return;
  }
  await withServiceDb((db) =>
    db
      .update(referralAttributions)
      .set({ referredPaidAt: paidAt })
      .where(
        and(
          eq(referralAttributions.id, row.id),
          isNull(referralAttributions.referredPaidAt),
        ),
      ),
  );
}

/** Grant any month this household is owed, as referrer or as the referred. */
export async function settleReferralRewardsForHousehold(
  householdId: string,
  now = new Date(),
): Promise<{ errors: number }> {
  if (!isSaaS() || !(await isReferralRewardsEnabled())) return { errors: 0 };
  return settleHouseholdSides(householdId, now, null);
}

/**
 * Settle this household's sides. `targets` null = manual settle: every side
 * of the household, reserved-only sides warn `reward_reserved_incomplete`.
 * With `targets` (cron): only the listed `attributionId:side` pairs, and a
 * side that is reserved-only on the fresh row is skipped without a warning.
 */
async function settleHouseholdSides(
  householdId: string,
  now: Date,
  targets: ReadonlySet<string> | null,
): Promise<{ errors: number }> {
  const rows = await withServiceDb((db) =>
    db
      .select()
      .from(referralAttributions)
      .where(
        or(
          eq(referralAttributions.referrerHouseholdId, householdId),
          eq(referralAttributions.referredHouseholdId, householdId),
        ),
      ),
  );
  let errors = 0;
  for (const row of rows) {
    try {
      for (const side of ["referrer", "referred"] as const) {
        if (sideHouseholdId(row, side) !== householdId) continue;
        if (targets) {
          if (!targets.has(sideTarget(row.id, side))) continue;
          if (sideIsReservedOnly(row, side)) continue;
        }
        await grantSide(row, side, now);
      }
    } catch (error) {
      errors += 1;
      logger.error("referral.reward_settle_failed", {
        householdId,
        message: error instanceof Error ? error.message : "failed",
      });
      safeReportException(error, {
        route: REFERRAL_SETTLE_SENTRY_ROUTE,
        tags: { event: "referral.reward_settle_failed" },
        extras: { householdId, attributionId: row.id },
      });
    }
  }
  return { errors };
}

export type ReferralSettlePassResult = {
  scanned: number;
  due: number;
  settled: number;
  errors: number;
};

/**
 * Grant months whose 14-day hold has ended. Idempotent. A household that
 * never opens Empfehlen still receives the invoice credit from the cron.
 * Pending-plan and cap-full sides are skipped so they cannot fill the batch.
 * Mid-flight intent / credited rows stay due until `grantedAt`. Reserved-only
 * sides are skipped (they need a human; see `reward_reserved_incomplete`).
 * Only the actionable side(s) of each row are settled, so a reserved-only
 * sibling side is never revisited or re-warned by the cron.
 */
export async function settleDueReferralRewards(input?: {
  limit?: number;
  now?: Date;
}): Promise<ReferralSettlePassResult> {
  if (!isSaaS() || !(await isReferralRewardsEnabled())) {
    return { scanned: 0, due: 0, settled: 0, errors: 0 };
  }
  const now = input?.now ?? new Date();
  const limit = input?.limit ?? REFERRAL_SETTLE_BATCH_LIMIT;
  const holdCutoff = new Date(now.getTime() - REFERRAL_REWARD_HOLD_MS);
  const rows = await withServiceDb((db) =>
    db
      .select()
      .from(referralAttributions)
      .where(
        and(
          isNull(referralAttributions.rewardSkippedAt),
          isNotNull(referralAttributions.referredPaidAt),
          lte(referralAttributions.referredPaidAt, holdCutoff),
          or(
            isNull(referralAttributions.referrerGrantedAt),
            isNull(referralAttributions.referredGrantedAt),
          ),
        ),
      )
      .orderBy(asc(referralAttributions.referredPaidAt)),
  );

  const actionable: { row: AttributionRow; sides: RewardSide[] }[] = [];
  for (const row of rows) {
    const sides = await actionableSides(row, now);
    if (sides.length > 0) actionable.push({ row, sides });
  }
  const selected = actionable.slice(0, limit);

  const targetsByHousehold = new Map<string, Set<string>>();
  for (const { row, sides } of selected) {
    for (const side of sides) {
      const householdId = sideHouseholdId(row, side);
      let targets = targetsByHousehold.get(householdId);
      if (!targets) {
        targets = new Set<string>();
        targetsByHousehold.set(householdId, targets);
      }
      targets.add(sideTarget(row.id, side));
    }
  }

  let settled = 0;
  let errors = 0;
  for (const [householdId, targets] of targetsByHousehold) {
    try {
      const pass = await settleHouseholdSides(householdId, now, targets);
      settled += 1;
      errors += pass.errors;
    } catch (error) {
      errors += 1;
      logger.error("referral.reward_settle_pass_failed", {
        householdId,
        message: error instanceof Error ? error.message : "failed",
      });
      safeReportException(error, {
        route: REFERRAL_SETTLE_SENTRY_ROUTE,
        tags: { event: "referral.reward_settle_pass_failed" },
        extras: { householdId },
      });
    }
  }

  logger.info("referral.reward_settle.cron_scan", {
    due: actionable.length,
    scanned: selected.length,
    settled,
    errors,
    limit,
  });

  return {
    scanned: selected.length,
    due: actionable.length,
    settled,
    errors,
  };
}
