import "server-only";

/**
 * Irreversible part of the contract-request flow (Legal NOTES §9):
 * ops Execute (super_admin, after identity check) and the customer's
 * "Das war ich nicht" objection. Split out of contract-request-service.ts.
 */

import {
  LATE_APPLY_STRIPE_ACTION,
  OBJECTION_AFTER_END_OPS_NOTE,
} from "@/lib/billing/contract-request-late-refund";
import {
  type AnyRefundCalc,
  appendNote,
  type ContractRequestDeps,
  type ContractRequestPatch,
  calculateRefundFor,
  errorMessage,
  hadExtraordinaryWithoutReason,
  idemKey,
  outcomeForDecision,
  receiptFromRow,
  retrieveSubscription,
  runStripeAction,
  type StoredContractRequest,
  toMatchFacts,
} from "@/lib/billing/contract-request-service";
import {
  type ContractObjectionOutcome,
  type ContractRequestStatus,
  type ContractWindowStatus,
  canExecuteContractRequest,
  contractExecutionMode,
  decideContractRequest,
  parseDeferredStripeAction,
  resolveWithdrawalWindowStatus,
} from "@/lib/billing/contract-request-shared";

// ── Execute (ops, super_admin) ──

async function auditExecute(
  deps: ContractRequestDeps,
  requestId: string,
  actorUserId: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  try {
    await deps.store.audit({
      action: "contract_request.executed",
      requestId,
      actorUserId,
      metadata,
    });
  } catch (error) {
    deps.logger?.warn("contract_request.audit_failed", {
      id: requestId,
      message: errorMessage(error),
    });
  }
}

export type ExecuteContractRequestResult =
  | {
      ok: true;
      alreadyExecuted: boolean;
      status: ContractRequestStatus;
      stripeAction: string | null;
    }
  | {
      ok: false;
      code: "NOT_FOUND" | "OBJECTED" | "NOT_EXECUTABLE" | "IN_PROGRESS";
    };

/**
 * The irreversible step for extraordinary cancellations and withdrawals,
 * after ops matched name / e-mail / contract. Idempotent (atomic claim +
 * `executed_at` + Stripe idempotency keys), blocked after an objection,
 * audited. Callers must enforce super_admin (route does).
 */
export async function executeContractRequest(
  id: string,
  actorUserId: string,
  deps: ContractRequestDeps,
): Promise<ExecuteContractRequestResult> {
  const now = deps.now?.() ?? new Date();
  const log = deps.logger;
  const settled = (
    r: StoredContractRequest,
  ): ExecuteContractRequestResult | null => {
    if (r.executedAt) {
      return {
        ok: true,
        alreadyExecuted: true,
        status: r.status,
        stripeAction: r.stripeAction,
      };
    }
    // An objection is the fact `objectedAt` records. The status is a
    // consequence of it, so read the fact and keep the status only as a
    // fallback for rows written before the column existed.
    if (r.objectedAt || r.status === "objected") {
      return { ok: false, code: "OBJECTED" };
    }
    return null;
  };

  const current = await deps.store.findById(id);
  if (!current) return { ok: false, code: "NOT_FOUND" };
  const early = settled(current);
  if (early) return early;
  if (!canExecuteContractRequest(current)) {
    return { ok: false, code: "NOT_EXECUTABLE" };
  }

  const row = await deps.store.claimExecution(id, actorUserId, now);
  if (!row) {
    const again = await deps.store.findById(id);
    return (again && settled(again)) ?? { ok: false, code: "IN_PROGRESS" };
  }

  let notes = row.notes;
  const match = await deps.store.matchEmail(row.email);
  const retrieved = await retrieveSubscription(id, match, deps);
  if (retrieved.failed) notes = appendNote(notes, "stripe retrieve failed");
  const subscription = retrieved.subscription;

  let consent: { at: Date; version: string | null } | null = null;
  let windowStatus: ContractWindowStatus | null = null;
  if (row.type === "withdraw") {
    if (match.householdId && match.role !== "none") {
      consent = await deps.store.latestConsent(match.householdId);
    }
    // Contract conclusion = Stripe checkout (subscription start), incl. trial.
    const concludedAt = subscription?.startedAt ?? consent?.at ?? null;
    windowStatus =
      match.role === "none"
        ? "unknown"
        : resolveWithdrawalWindowStatus(concludedAt, row.submittedAt);
  }

  const decision = decideContractRequest({
    type: row.type,
    kind: row.kind,
    requestedDate: row.requestedDate,
    match: toMatchFacts(match, subscription),
    windowStatus,
    // Dates count from the declaration, not from the ops click.
    now: row.submittedAt,
  });

  // S2: an objection may have landed after the claim (the claim only checks
  // it once). Re-check right before the irreversible Stripe call; if it won,
  // release the claim and leave the objection's status untouched.
  const beforeStripe = await deps.store.findById(id);
  if (!beforeStripe || beforeStripe.objectedAt) {
    await deps.store.update(id, { executionClaimedAt: null, executedBy: null });
    await auditExecute(deps, id, actorUserId, {
      aborted: "objected_before_stripe",
    });
    return { ok: false, code: "OBJECTED" };
  }

  const run = await runStripeAction({
    id,
    decision,
    subscription,
    allowed: [
      "set_cancel_at_period_end",
      "set_cancel_at_date",
      "cancel_immediately",
    ],
    now,
    deps,
    companionSubscriptionId: match.companionStripeSubscriptionId,
    companionMode: match.companionStripeMode,
  });
  if (run.note) notes = appendNote(notes, run.note);
  // A failed Stripe retrieve leaves the subscription unknown, so the decision
  // falls back to a review with no Stripe action. That must not be read as a
  // completed step: the request goes back to the queue for ops to retry.
  const stripeUnavailable = retrieved.failed;

  // One refund entry per contract request: never recalculated once set.
  let refundCalc: AnyRefundCalc | null = null;
  if (row.refundAmountCents === null) {
    const refund = await calculateRefundFor({
      id,
      row,
      decision,
      subscription,
      consentVersion: consent?.version ?? null,
      contractEndAt: run.contractEndAt,
      stripeOk: run.ok,
      deps,
    });
    refundCalc = refund.calc;
    if (refund.note) notes = appendNote(notes, refund.note);
  }
  if (decision.reviewReason) {
    notes = appendNote(notes, `review: ${decision.reviewReason}`);
  }

  // The Stripe step did not take effect. Read the explicit flag: a `_failed`
  // suffix only covers a thrown provider error, and a skipped step (no
  // subscription, no client) must not mark the request executed either.
  // A failed retrieve counts as a failed step for the same reason.
  const failed = run.failed || stripeUnavailable;
  // Stripe failure: back to the queue (claim released) so ops can retry.
  const status: ContractRequestStatus = failed
    ? "pending_review"
    : run.ok
      ? decision.status
      : "needs_review";
  const patch: ContractRequestPatch = {
    status,
    matchedUserId: match.userId,
    matchedHouseholdId: match.householdId,
    matchedSubscriptionId:
      match.stripeSubscriptionId ?? match.btcpayInvoiceId ?? null,
    matchedRole: match.role,
    windowStatus,
    stripeAction: run.stripeAction,
    contractEndAt: run.contractEndAt,
    refundReviewRequired: decision.refundReviewRequired,
    ...(refundCalc
      ? {
          refundAmountCents: refundCalc.refundCents,
          refundCurrency: refundCalc.currency,
          refundCalc,
        }
      : {}),
    executedAt: failed ? null : now,
    executedBy: failed ? null : actorUserId,
    executionClaimedAt: failed ? null : now,
    processedAt: status === "processed" ? now : null,
    notes,
  };
  // S2: final write only while no objection exists (WHERE objected_at IS NULL).
  if (!(await deps.store.updateIfNotObjected(id, patch))) {
    // The objection arrived while Stripe ran. Record what actually happened
    // (never "blocked") and hand it to ops; the customer was told needs_ops.
    const ranStripe = run.ok && decision.stripeAction !== "none";
    await deps.store.update(id, {
      ...patch,
      status: failed ? "objected" : "needs_review",
      processedAt: null,
      objectionOutcome: failed ? "blocked" : "needs_ops",
      notes: appendNote(
        notes,
        failed
          ? "objection during Execute; Stripe step failed — nothing changed"
          : `objection during Execute; ${ranStripe ? `Stripe ${run.stripeAction} already ran` : "no Stripe change"} — ops follow-up`,
      ),
    });
    await auditExecute(deps, id, actorUserId, {
      stripeAction: run.stripeAction,
      ok: run.ok,
      status: failed ? "objected" : "needs_review",
      raced: "objection_during_execute",
    });
    if (failed) return { ok: false, code: "OBJECTED" };
    return {
      ok: true,
      alreadyExecuted: false,
      status: "needs_review",
      stripeAction: run.stripeAction,
    };
  }

  await auditExecute(deps, id, actorUserId, {
    stripeAction: run.stripeAction,
    ok: run.ok,
    status,
    reviewReason: decision.reviewReason,
  });

  if (failed) return { ok: false, code: "NOT_EXECUTABLE" };

  // Tell the account inbox once something actually changed in Stripe.
  if (run.ok && decision.stripeAction !== "none") {
    const outcome = outcomeForDecision({
      type: row.type,
      decision,
      match,
      windowStatus,
      contractEndAt: run.contractEndAt,
      stripeActionOk: true,
      refundCalc: refundCalc,
    });
    try {
      await deps.mail.sendReceipt({
        to: row.email,
        receipt: receiptFromRow(row, hadExtraordinaryWithoutReason(row)),
        outcome,
        locale: row.locale,
      });
    } catch (error) {
      log?.error("contract_request.execute_mail_failed", {
        id,
        message: errorMessage(error),
      });
    }
  }

  return {
    ok: true,
    alreadyExecuted: false,
    status,
    stripeAction: run.stripeAction,
  };
}

// ── Objection ("Das war ich nicht") ──

/**
 * API outcome. `recorded` = neutral answer for a replayed link (no state is
 * revealed). `ended` = the subscription had already ended before the
 * objection arrived: recorded as `needs_ops` for ops, and the customer is told
 * how to get paid access back without paying twice.
 */
export type ContractObjectionApiOutcome =
  | ContractObjectionOutcome
  | "recorded"
  | "ended";

export type ContractObjectionResult =
  | { ok: true; outcome: ContractObjectionApiOutcome }
  | { ok: false; code: "NOT_FOUND" };

const ENDED_SUBSCRIPTION_STATUSES = new Set(["canceled", "incomplete_expired"]);

/**
 * Called after the signed link token was verified. Ordinary cancellation:
 * revert our Stripe schedule (or drop a deferred one before it reaches
 * Stripe); after the subscription already ended → ops with a clear state.
 * Pending declaration: block Execute; Execute in flight or done → ops.
 * Idempotent; the first use wins (`objected_at`). Always audited, ops notified.
 */
export async function recordContractObjection(
  requestId: string,
  deps: ContractRequestDeps,
): Promise<ContractObjectionResult> {
  const now = deps.now?.() ?? new Date();
  const log = deps.logger;
  const row = await deps.store.findById(requestId);
  if (!row) return { ok: false, code: "NOT_FOUND" };
  if (row.objectedAt) return { ok: true, outcome: "recorded" };
  if (!(await deps.store.recordObjection(requestId, now))) {
    return { ok: true, outcome: "recorded" };
  }
  // Re-read after the claim: Execute / deferred apply may have raced us.
  // Neither can claim the row any more (both require objected_at IS NULL).
  const fresh = (await deps.store.findById(requestId)) ?? row;
  let notes = fresh.notes;
  const patch: ContractRequestPatch = {};
  let outcome: ContractObjectionOutcome;
  let apiOutcome: ContractObjectionApiOutcome | null = null;
  let status: ContractRequestStatus;

  const deferred = parseDeferredStripeAction(fresh.stripeAction);
  const ours =
    fresh.stripeAction === "set_cancel_at_period_end" ||
    fresh.stripeAction === "set_cancel_at_date" ||
    // Late apply already ended the plan: revertOrReportEnded → "ended".
    fresh.stripeAction === LATE_APPLY_STRIPE_ACTION;
  const revertPatch = (action: string): void => {
    patch.stripeAction = `${action}_reverted`;
    patch.contractEndAt = null;
    patch.stripeApplyAt = null;
    // No end → no unused-months refund.
    patch.refundReviewRequired = false;
  };

  if (
    contractExecutionMode(fresh.type, fresh.kind) === "immediate_reversible"
  ) {
    if (deferred && !fresh.executionClaimedAt) {
      // S1: the schedule never reached Stripe — nothing to undo there.
      revertPatch(fresh.stripeAction as string);
      outcome = "reverted";
      status = "objected";
    } else if (deferred || ours) {
      // Live schedule in Stripe, or a deferred apply in flight / crashed
      // mid-way (revert is a no-op if it never landed; the apply job
      // re-checks the objection and reverts again with its own key).
      const mode =
        (deferred ?? fresh.stripeAction) === "set_cancel_at_period_end"
          ? "period_end"
          : "cancel_at";
      const reverted = await revertOrReportEnded({
        requestId,
        subscriptionId: fresh.matchedSubscriptionId,
        mode,
        deps,
      });
      if (reverted === "reverted") {
        revertPatch(fresh.stripeAction as string);
        outcome = "reverted";
        status = "objected";
      } else if (reverted === "ended") {
        // Paid access already ended at the confirmed end. Stripe cannot
        // revive a cancelled subscription. Legal NOTES §9.1a no. 4: a restart
        // happens only at the customer's explicit request — same price and
        // term, from the day of the request, confirmed in text form, gap not
        // billed. The household stayed on the free plan, data intact.
        patch.stripeAction = `${fresh.stripeAction}_ended_before_objection`;
        notes = appendNote(notes, OBJECTION_AFTER_END_OPS_NOTE);
        outcome = "needs_ops";
        apiOutcome = "ended";
        status = "needs_review";
      } else {
        notes = appendNote(notes, "objection: Stripe revert failed");
        outcome = "needs_ops";
        status = "needs_review";
      }
    } else {
      // Nothing of ours in Stripe (no match / skipped / already scheduled).
      outcome = "blocked";
      status = "objected";
    }
  } else if (fresh.executedAt || fresh.executionClaimedAt) {
    // Done, or Execute in flight: it re-checks before Stripe and in its final
    // conditional write, but we cannot promise "blocked" here (S2).
    if (!fresh.executedAt) {
      notes = appendNote(notes, "objection while Execute was in flight");
    }
    outcome = "needs_ops";
    status = "needs_review";
  } else {
    outcome = "blocked";
    status = "objected";
  }
  notes = appendNote(notes, `objection (${outcome}) at ${now.toISOString()}`);

  await deps.store.update(requestId, {
    ...patch,
    status,
    objectionOutcome: outcome,
    notes,
  });
  try {
    await deps.store.audit({
      action: "contract_request.objected",
      requestId,
      metadata: { outcome, previousStatus: fresh.status },
    });
  } catch (error) {
    log?.warn("contract_request.audit_failed", {
      id: requestId,
      message: errorMessage(error),
    });
  }
  try {
    await deps.mail.sendSupport({
      row: { ...fresh, status, notes },
      decision: null,
      match: null,
      windowStatus: null,
      contractEndAt: null,
      stripeAction: patch.stripeAction ?? fresh.stripeAction,
      refundCalc: null,
    });
  } catch (error) {
    log?.error("contract_request.support_send_failed", {
      id: requestId,
      message: errorMessage(error),
    });
  }
  return { ok: true, outcome: apiOutcome ?? outcome };
}

/**
 * Undo our schedule in Stripe. Checks first whether the subscription has
 * already ended (Stripe rejects updates on a cancelled subscription).
 */
async function revertOrReportEnded(input: {
  requestId: string;
  subscriptionId: string | null;
  mode: "period_end" | "cancel_at";
  deps: ContractRequestDeps;
}): Promise<"reverted" | "ended" | "failed"> {
  const { deps, requestId } = input;
  if (!input.subscriptionId || !deps.stripe) return "failed";
  try {
    const sub = await deps.stripe.retrieve(input.subscriptionId);
    if (sub && ENDED_SUBSCRIPTION_STATUSES.has(sub.status)) return "ended";
  } catch (error) {
    // Unknown state: still try the revert below.
    deps.logger?.warn("contract_request.objection_retrieve_failed", {
      id: requestId,
      message: errorMessage(error),
    });
  }
  try {
    await deps.stripe.revertCancel(
      input.subscriptionId,
      input.mode,
      idemKey(requestId, "revert"),
    );
    return "reverted";
  } catch (error) {
    deps.logger?.error("contract_request.objection_revert_failed", {
      id: requestId,
      message: errorMessage(error),
    });
    return "failed";
  }
}
