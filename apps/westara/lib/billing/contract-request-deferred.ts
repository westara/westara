import "server-only";

/**
 * Deferred ordinary cancellations (S1, Quality HOLD cc2c029).
 *
 * When the contract end of an anonymous ordinary cancellation falls inside
 * the objection window, submit records the declaration as effective (receipt
 * + end date immediately, § 312k Abs. 4 BGB) but does not touch Stripe. This
 * job applies the reversible schedule CONTRACT_DEFERRED_APPLY_LEAD_HOURS
 * before the end, so the customer is never billed for a new period, while an
 * objection before that point needs no Stripe call at all.
 *
 * Races with the objection link: the claim and the final write both require
 * `objected_at IS NULL`. If an objection lands while Stripe runs, the final
 * write loses and the schedule is reverted right away (own idempotency key).
 *
 * Late apply (Legal NOTES §9.1a no. 2): if the job only gets to the row at or
 * after the confirmed end (or Stripe already started the next period), the
 * plan is ended at once and every charge for a period after the end is
 * refunded IN FULL automatically (contract-request-late-refund.ts), with an
 * ops alert and a customer notice. `stripe_apply_at` stays on the row after
 * the apply: it marks the row as cancelled through this flow, which is what
 * the `invoice.paid` webhook keys the same refund on.
 *
 * Date source: the confirmed end is the subscription's Stripe
 * `current_period_end` captured at the declaration (only
 * `set_cancel_at_period_end` is ever deferred). The job never replaces it;
 * if Stripe's period end has moved since, ops get an alert.
 */

import {
  LATE_APPLY_STRIPE_ACTION,
  OBJECTION_AFTER_END_OPS_NOTE,
  refundChargesAfterContractEnd,
} from "@/lib/billing/contract-request-late-refund";
import {
  appendNote,
  type ContractRequestDeps,
  errorMessage,
  idemKey,
  runStripeAction,
} from "@/lib/billing/contract-request-service";
import {
  type ContractRequestDecision,
  parseDeferredStripeAction,
} from "@/lib/billing/contract-request-shared";

export type DeferredApplyOutcome =
  | "applied"
  | "reverted_after_objection"
  | "ended"
  | "missed"
  | "failed"
  | "skipped";

export type DeferredApplyPassResult = {
  scanned: number;
  applied: number;
  reverted: number;
  missed: number;
  failed: number;
  skipped: number;
};

const ENDED = new Set(["canceled", "incomplete_expired"]);

const seconds = (at: Date) => Math.floor(at.getTime() / 1000);

/** Late: at/after the confirmed end, or Stripe already began a new period. */
export function isLateDeferredApply(input: {
  now: Date;
  contractEndAt: Date | null;
  currentPeriodStart: Date | null;
}): boolean {
  const end = input.contractEndAt;
  if (!end) return false;
  if (input.now.getTime() >= end.getTime()) return true;
  return Boolean(
    input.currentPeriodStart &&
      seconds(input.currentPeriodStart) >= seconds(end),
  );
}

async function refundLate(
  id: string,
  deps: ContractRequestDeps,
): Promise<boolean> {
  try {
    const res = await refundChargesAfterContractEnd({
      requestId: id,
      source: "deferred_apply",
      deps,
    });
    return res.failed.length === 0;
  } catch (error) {
    deps.logger?.error("contract_request.late_refund_failed", {
      id,
      message: errorMessage(error),
    });
    deps.alert?.("contract_request.late_charge_refund_failed", {
      id,
      source: "deferred_apply",
      message: errorMessage(error),
    });
    const fresh = await deps.store.findById(id);
    await deps.store.update(id, {
      status: "needs_review",
      notes: appendNote(
        fresh?.notes ?? null,
        "late charge refund FAILED (Stripe listing) — refund every charge after the confirmed end by hand",
      ),
    });
    return false;
  }
}

/** One row. Safe to call repeatedly / concurrently (atomic claim). */
export async function applyDeferredContractSchedule(
  id: string,
  deps: ContractRequestDeps,
): Promise<DeferredApplyOutcome> {
  const now = deps.now?.() ?? new Date();
  const log = deps.logger;
  const row = await deps.store.claimDeferredApply(id, now);
  if (!row) return "skipped";
  const action = parseDeferredStripeAction(row.stripeAction);
  let notes = row.notes;
  const release = async (
    outcome: DeferredApplyOutcome,
    note: string,
  ): Promise<DeferredApplyOutcome> => {
    // Keep it deferred so the next run retries; ops sees needs_review.
    await deps.store.updateIfNotObjected(id, {
      executionClaimedAt: null,
      status: "needs_review",
      notes: appendNote(notes, note),
    });
    return outcome;
  };
  if (!action || !row.matchedSubscriptionId || !deps.stripe) {
    return release("failed", "deferred apply: no subscription / Stripe");
  }

  let subscription: Awaited<
    ReturnType<NonNullable<ContractRequestDeps["stripe"]>["retrieve"]>
  > = null;
  try {
    subscription = await deps.stripe.retrieve(row.matchedSubscriptionId);
  } catch (error) {
    log?.warn("contract_request.deferred_retrieve_failed", {
      id,
      message: errorMessage(error),
    });
    return release("failed", "deferred apply: Stripe retrieve failed");
  }
  const endAt = row.contractEndAt ?? null;
  if (!subscription || ENDED.has(subscription.status)) {
    // Already over in Stripe: nothing new can be charged — but refund
    // anything that was charged for a period after the end.
    await deps.store.updateIfNotObjected(id, {
      stripeAction: `${action}_ended`,
      executionClaimedAt: null,
      notes: appendNote(notes, "deferred apply: subscription already ended"),
    });
    if (endAt) await refundLate(id, deps);
    return "ended";
  }

  // Date-source rule: the confirmed end is Stripe's current_period_end from
  // the declaration. It is never recomputed; drift is only reported.
  if (
    action === "set_cancel_at_period_end" &&
    endAt &&
    subscription.periodEnd &&
    seconds(subscription.periodEnd) !== seconds(endAt) &&
    subscription.periodEnd.getTime() > now.getTime()
  ) {
    const drift = {
      id,
      confirmedEnd: endAt.toISOString(),
      stripePeriodEnd: subscription.periodEnd.toISOString(),
    };
    log?.error("contract_request.period_end_drift", drift);
    deps.alert?.("contract_request.period_end_drift", drift);
    notes = appendNote(
      notes,
      `Stripe current_period_end moved to ${drift.stripePeriodEnd} (confirmed end ${drift.confirmedEnd}) — check; any charge after the confirmed end is refunded automatically`,
    );
  }

  const late = isLateDeferredApply({
    now,
    contractEndAt: endAt,
    currentPeriodStart: subscription.currentPeriodStart,
  });
  if (late) return applyLate({ id, row, notes, endAt, deps });

  const decision: ContractRequestDecision = {
    status: "processed",
    stripeAction: action,
    reviewReason: null,
    refundReviewRequired: false,
    contractEndAt: endAt,
    cancelAt: action === "set_cancel_at_date" ? endAt : null,
  };
  const match = await deps.store.matchEmail(row.email);
  const run = await runStripeAction({
    id,
    decision,
    subscription,
    allowed: ["set_cancel_at_period_end", "set_cancel_at_date"],
    now,
    deps,
    companionSubscriptionId: match.companionStripeSubscriptionId,
    companionMode: match.companionStripeMode,
  });
  if (!run.ok) {
    return release(
      "failed",
      `deferred apply failed (${run.stripeAction ?? action})`,
    );
  }
  const won = await deps.store.updateIfNotObjected(id, {
    stripeAction: run.stripeAction,
    // The confirmed end stays what the receipt said.
    contractEndAt: endAt ?? run.contractEndAt,
    executionClaimedAt: null,
    status: "processed",
    notes,
  });
  if (!won) {
    // Objection arrived while Stripe ran: undo at once. Own idempotency key:
    // the objection may have used "revert" before our schedule landed.
    const mode =
      action === "set_cancel_at_period_end" ? "period_end" : "cancel_at";
    try {
      await deps.stripe.revertCancel(
        row.matchedSubscriptionId,
        mode,
        idemKey(id, "revert_after_deferred_apply"),
      );
      await deps.store.update(id, {
        stripeAction: `${row.stripeAction}_reverted`,
        contractEndAt: null,
        stripeApplyAt: null,
        executionClaimedAt: null,
        refundReviewRequired: false,
        status: "objected",
        objectionOutcome: "reverted",
        notes: appendNote(notes, "objection during deferred apply — reverted"),
      });
      return "reverted_after_objection";
    } catch (error) {
      log?.error("contract_request.deferred_revert_failed", {
        id,
        message: errorMessage(error),
      });
      await deps.store.update(id, {
        stripeAction: run.stripeAction,
        stripeApplyAt: null,
        executionClaimedAt: null,
        status: "needs_review",
        objectionOutcome: "needs_ops",
        notes: appendNote(
          notes,
          "objection during deferred apply — Stripe revert FAILED, undo by hand",
        ),
      });
      return "failed";
    }
  }
  await auditApplied(id, run.stripeAction, false, deps);
  return "applied";
}

/**
 * Past the confirmed end: end the plan now (no proration, no new invoice)
 * and refund every charge after the end in full, automatically.
 */
async function applyLate(input: {
  id: string;
  row: { matchedSubscriptionId: string | null };
  notes: string | null;
  endAt: Date | null;
  deps: ContractRequestDeps;
}): Promise<DeferredApplyOutcome> {
  const { id, deps, endAt } = input;
  let notes = input.notes;
  const subId = input.row.matchedSubscriptionId;
  if (!subId || !deps.stripe) return "failed";
  try {
    await deps.stripe.cancelNow(subId, idemKey(id, "late_cancel_now"));
  } catch (error) {
    deps.logger?.error("contract_request.late_cancel_failed", {
      id,
      message: errorMessage(error),
    });
    deps.alert?.("contract_request.late_cancel_failed", {
      id,
      message: errorMessage(error),
    });
    await deps.store.updateIfNotObjected(id, {
      executionClaimedAt: null,
      status: "needs_review",
      notes: appendNote(notes, "late apply: Stripe cancel FAILED — retrying"),
    });
    return "failed";
  }
  notes = appendNote(
    notes,
    "deferred apply ran after the confirmed end — plan ended now; charges after the end are refunded in full automatically",
  );
  const won = await deps.store.updateIfNotObjected(id, {
    stripeAction: LATE_APPLY_STRIPE_ACTION,
    contractEndAt: endAt,
    executionClaimedAt: null,
    status: "processed",
    refundReviewRequired: false,
    notes,
  });
  if (!won) {
    // Objection landed meanwhile: the plan is already over in Stripe.
    await deps.store.update(id, {
      stripeAction: `${LATE_APPLY_STRIPE_ACTION}_ended_before_objection`,
      executionClaimedAt: null,
      status: "needs_review",
      objectionOutcome: "needs_ops",
      notes: appendNote(notes, OBJECTION_AFTER_END_OPS_NOTE),
    });
  }
  const refunded = await refundLate(id, deps);
  await auditApplied(id, LATE_APPLY_STRIPE_ACTION, true, deps);
  return refunded ? "missed" : "failed";
}

async function auditApplied(
  id: string,
  stripeAction: string | null,
  late: boolean,
  deps: ContractRequestDeps,
): Promise<void> {
  try {
    await deps.store.audit({
      action: "contract_request.deferred_applied",
      requestId: id,
      metadata: { stripeAction, missed: late },
    });
  } catch (error) {
    deps.logger?.warn("contract_request.audit_failed", {
      id,
      message: errorMessage(error),
    });
  }
}

/** Cron pass: every due deferred schedule, oldest first. */
export async function runDeferredContractApplyPass(
  deps: ContractRequestDeps,
  limit = 100,
): Promise<DeferredApplyPassResult> {
  const now = deps.now?.() ?? new Date();
  const due = await deps.store.listDeferredDue(now, limit);
  const result: DeferredApplyPassResult = {
    scanned: due.length,
    applied: 0,
    reverted: 0,
    missed: 0,
    failed: 0,
    skipped: 0,
  };
  for (const row of due) {
    let outcome: DeferredApplyOutcome;
    try {
      outcome = await applyDeferredContractSchedule(row.id, deps);
    } catch (error) {
      deps.logger?.error("contract_request.deferred_apply_failed", {
        id: row.id,
        message: errorMessage(error),
      });
      outcome = "failed";
    }
    if (outcome === "applied" || outcome === "ended") result.applied += 1;
    else if (outcome === "reverted_after_objection") result.reverted += 1;
    else if (outcome === "missed") result.missed += 1;
    else if (outcome === "failed") result.failed += 1;
    else result.skipped += 1;
  }
  return result;
}
