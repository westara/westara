/**
 * § 312k / § 356a declaration pipeline — ports-and-adapters so the legal
 * rules are unit-testable without DB, Stripe, or Resend.
 *
 * 1. `submitContractRequest` — record the declaration (the legal moment of
 *    receipt, Legal NOTES §9: effect + timestamp = submit) and return the
 *    on-screen receipt. Never matches accounts, so the response is identical
 *    for every e-mail (anti-enumeration). Repeats return a generic receipt.
 * 2. `processContractRequest` — runs after the response: match, receipts with
 *    the "Das war ich nicht" link, ops notification. Only an ORDINARY
 *    cancellation touches Stripe here, and only reversibly (cancel_at_period_end
 *    / cancel_at, proration none) — and not at all when the end falls inside
 *    the objection window: then the schedule is deferred to just before the
 *    end (contract-request-deferred.ts, S1). Extraordinary cancellations and
 *    withdrawals make zero Stripe calls and wait in `pending_review`.
 * 3. `executeContractRequest` — the irreversible step (end access, refund
 *    calculation), triggered by a super_admin in /ops/contracts. Idempotent,
 *    blocked after an objection. Single gate: `canExecuteContractRequest`.
 * 4. `recordContractObjection` — the signed "Das war ich nicht" link: reverts
 *    an ordinary schedule or blocks execution; always audited.
 */
import "server-only";

import { createHash, createHmac } from "node:crypto";

import {
  type ContractRefundCalc,
  calculateUnusedMonthsRefund,
  type LateChargeRefundCalc,
  type UnusedMonthsRefundCalc,
} from "@/lib/billing/contract-refund-shared";
import { settleCompanionStripeSubscription } from "@/lib/billing/contract-request-companion";
import type { ContractReceiptOutcome } from "@/lib/billing/contract-request-email-shared";
import type {
  ContractMailPort,
  ContractStripePort,
} from "@/lib/billing/contract-request-ports";
import {
  berlinDayKey,
  type ContractMatchFacts,
  type ContractMatchRole,
  type ContractObjectionOutcome,
  type ContractPlanHint,
  type ContractRequestDecision,
  type ContractRequestInput,
  type ContractRequestKind,
  type ContractRequestReceipt,
  type ContractRequestStatus,
  type ContractRequestType,
  type ContractSubscriptionFacts,
  type ContractWindowStatus,
  contractExecutionMode,
  contractRequestReference,
  type DeferrableStripeAction,
  decideContractRequest,
  deferredStripeAction,
  deferredStripeApplyAt,
  resolveWithdrawalWindowStatus,
} from "@/lib/billing/contract-request-shared";
import type { StripeAccountMode } from "@/lib/billing/stripe-mode-shared";

export type StoredContractRequest = {
  id: string;
  type: ContractRequestType;
  kind: ContractRequestKind;
  name: string;
  email: string;
  confirmationEmail: string;
  planHint: ContractPlanHint | null;
  contractRef: string | null;
  requestedDate: string | null;
  orderDate: string | null;
  reason: string | null;
  locale: string;
  submittedAt: Date;
  status: ContractRequestStatus;
  notes: string | null;
  matchedSubscriptionId: string | null;
  stripeAction: string | null;
  refundAmountCents: number | null;
  objectedAt: Date | null;
  executedAt: Date | null;
  /** Stored refund calculation (late-charge refunds accumulate here). */
  refundCalc?: AnyRefundCalc | null;
  /** Known contract end (deferred schedules apply against this). */
  contractEndAt?: Date | null;
  /** Deferred ordinary cancellation: when the Stripe schedule is due. */
  stripeApplyAt?: Date | null;
  /** Execute / deferred-apply claim (in flight while set). */
  executionClaimedAt?: Date | null;
};

export type NewContractRequest = Omit<
  StoredContractRequest,
  | "id"
  | "status"
  | "submittedAt"
  | "matchedSubscriptionId"
  | "stripeAction"
  | "refundAmountCents"
  | "objectedAt"
  | "executedAt"
  | "contractEndAt"
  | "stripeApplyAt"
  | "executionClaimedAt"
  | "refundCalc"
> & {
  submittedAt: Date;
  idempotencyKey: string;
  ipHash: string | null;
  userAgent: string | null;
};

export type ContractRequestPatch = {
  status?: ContractRequestStatus;
  matchedUserId?: string | null;
  matchedHouseholdId?: string | null;
  matchedSubscriptionId?: string | null;
  matchedRole?: ContractMatchRole | null;
  windowStatus?: ContractWindowStatus | null;
  stripeAction?: string | null;
  contractEndAt?: Date | null;
  refundReviewRequired?: boolean;
  refundAmountCents?: number | null;
  refundCurrency?: string | null;
  refundCalc?: AnyRefundCalc | null;
  receiptEmailSentAt?: Date | null;
  accountEmailSentAt?: Date | null;
  supportEmailSentAt?: Date | null;
  processedAt?: Date | null;
  notes?: string | null;
  objectionOutcome?: ContractObjectionOutcome | null;
  executedAt?: Date | null;
  executedBy?: string | null;
  executionClaimedAt?: Date | null;
  stripeApplyAt?: Date | null;
};

export type ContractAuditAction =
  | "contract_request.declared"
  | "contract_request.objected"
  | "contract_request.executed"
  | "contract_request.deferred_applied"
  | "contract_request.late_refund";

export type ContractEmailMatch = {
  role: ContractMatchRole;
  userId: string | null;
  householdId: string | null;
  ambiguous: boolean;
  paymentMethod: "stripe" | "btcpay" | null;
  stripeSubscriptionId: string | null;
  /** The other account's subscription, cancelled in `companionStripeMode`. */
  companionStripeSubscriptionId?: string | null;
  companionStripeMode?: StripeAccountMode | null;
  btcpayInvoiceId: string | null;
};

export type ContractRequestStorePort = {
  /** Insert unless the idempotency key exists; returns the stored row. */
  insertIfAbsent(
    row: NewContractRequest,
  ): Promise<{ row: StoredContractRequest; created: boolean }>;
  findById(id: string): Promise<StoredContractRequest | null>;
  update(id: string, patch: ContractRequestPatch): Promise<void>;
  matchEmail(email: string): Promise<ContractEmailMatch>;
  /** Latest § 356(5) consent audit timestamp + version for the household. */
  latestConsent(
    householdId: string,
  ): Promise<{ at: Date; version: string | null } | null>;
  /**
   * Atomic claim for Execute: succeeds only while the row passes
   * `canExecuteContractRequest` and nobody else holds the claim.
   */
  claimExecution(
    id: string,
    actorUserId: string,
    at: Date,
  ): Promise<StoredContractRequest | null>;
  /** Atomic: sets `objected_at` only if still null; false = already recorded. */
  recordObjection(id: string, at: Date): Promise<boolean>;
  /**
   * Conditional write for Execute / deferred apply: only while no objection
   * was recorded (`WHERE objected_at IS NULL`). false = an objection won.
   */
  updateIfNotObjected(
    id: string,
    patch: ContractRequestPatch,
  ): Promise<boolean>;
  /** Deferred ordinary cancellations whose Stripe schedule is due. */
  listDeferredDue(now: Date, limit: number): Promise<StoredContractRequest[]>;
  /**
   * Atomic claim for the deferred apply: row still deferred, no objection,
   * no live claim (a claim older than the stale window can be taken over).
   */
  claimDeferredApply(
    id: string,
    at: Date,
  ): Promise<StoredContractRequest | null>;
  /**
   * Cancellations of this subscription that went through the deferral flow
   * (`stripe_apply_at` set), not objected, with a confirmed end — the rows a
   * late renewal charge must be refunded for.
   */
  findLateRefundCandidates(
    subscriptionId: string,
  ): Promise<StoredContractRequest[]>;
  /** Durable audit trail of every declaration / objection / execution. */
  audit(entry: {
    action: ContractAuditAction;
    requestId: string;
    actorUserId?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<void>;
};

// Stripe + mail ports live in ./contract-request-ports.ts (god-file cap).
export type {
  ContractMailPort,
  ContractPaidInvoice,
  ContractStripePort,
} from "@/lib/billing/contract-request-ports";

export type ContractRefundCalculator = (input: {
  subscription: NonNullable<
    Awaited<ReturnType<ContractStripePort["retrieve"]>>
  >;
  payments: Awaited<ReturnType<ContractStripePort["listPayments"]>>;
  receivedAt: Date;
  consentVersion: string | null;
}) => ContractRefundCalc;

export type ContractRequestDeps = {
  store: ContractRequestStorePort;
  stripe: ContractStripePort | null;
  mail: ContractMailPort;
  calculateRefund: ContractRefundCalculator;
  /** Signed, expiring objection link for a request (null = none). */
  objectionUrl?: (requestId: string, issuedAt: Date) => string | null;
  logger?: {
    info: (msg: string, meta?: Record<string, unknown>) => void;
    warn: (msg: string, meta?: Record<string, unknown>) => void;
    error: (msg: string, meta?: Record<string, unknown>) => void;
  };
  /** Ops alert to Sentry (production: reportException). */
  alert?: (event: string, meta: Record<string, unknown>) => void;
  now?: () => Date;
};

// ── Hashing ──

export function contractRequestIdempotencyKey(
  input: Pick<
    ContractRequestInput,
    "type" | "kind" | "email" | "requestedDate" | "orderDate"
  >,
  at: Date,
): string {
  return createHash("sha256")
    .update(
      [
        "contract-request:v1",
        input.type,
        input.kind,
        input.email.trim().toLowerCase(),
        input.requestedDate ?? "next",
        input.orderDate ?? "-",
        berlinDayKey(at),
      ].join("|"),
    )
    .digest("hex");
}

export function hashContractRequestIp(
  ip: string | null | undefined,
  secret: string,
): string | null {
  const trimmed = ip?.trim();
  if (!trimmed || trimmed === "unknown") return null;
  return createHmac("sha256", secret)
    .update(`westara-contract-ip:v1:${trimmed}`)
    .digest("hex");
}

export function clipUserAgent(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, 256) : null;
}

export function receiptFromRow(
  row: StoredContractRequest,
  extraordinaryWithoutReason = false,
): ContractRequestReceipt {
  return {
    reference: contractRequestReference(row.id),
    type: row.type,
    kind: row.kind,
    extraordinaryWithoutReason,
    submittedAt: row.submittedAt.toISOString(),
    name: row.name,
    email: row.email,
    confirmationEmail: row.confirmationEmail,
    plan: row.planHint ?? "unknown",
    contractRef: row.contractRef,
    requestedDate: row.requestedDate,
    orderDate: row.orderDate,
    reason: row.reason,
  };
}

const EXTRAORDINARY_WITHOUT_REASON_NOTE =
  "extraordinary selected without reason — treated as ordinary";

export function hadExtraordinaryWithoutReason(
  row: StoredContractRequest,
): boolean {
  return Boolean(row.notes?.includes(EXTRAORDINARY_WITHOUT_REASON_NOTE));
}

export type AnyRefundCalc =
  | ContractRefundCalc
  | UnusedMonthsRefundCalc
  | LateChargeRefundCalc;

/** Receipt for a honeypot hit — looks real, stores nothing, mails nothing. */
export function decoyReceipt(
  input: ContractRequestInput,
  at: Date,
): ContractRequestReceipt {
  const fake = createHash("sha256")
    .update(`decoy:${input.email}:${at.getTime()}`)
    .digest("hex");
  return {
    reference: fake.slice(0, 10).toUpperCase(),
    type: input.type,
    kind: input.kind,
    extraordinaryWithoutReason: input.extraordinaryWithoutReason,
    submittedAt: at.toISOString(),
    name: input.name,
    email: input.email,
    confirmationEmail: input.confirmationEmail,
    plan: input.plan,
    contractRef: input.contractRef,
    requestedDate: input.requestedDate,
    orderDate: input.orderDate,
    reason: input.reason,
  };
}

// ── Submit ──

export type SubmitContractRequestResult = {
  receipt: ContractRequestReceipt;
  /** Row id to process after the response (null for decoys / repeats). */
  processId: string | null;
};

/**
 * Receipt for a repeat submit (same Berlin day, type, kind, e-mail). Carries
 * nothing from the stored row — no name, e-mail, reference, contract ref,
 * reason, or original timestamp (PR #21 review). The client renders what the
 * caller entered itself.
 */
export function genericRepeatReceipt(
  input: ContractRequestInput,
  at: Date,
): ContractRequestReceipt {
  return {
    generic: true,
    reference: "",
    type: input.type,
    kind: input.kind,
    extraordinaryWithoutReason: input.extraordinaryWithoutReason,
    submittedAt: at.toISOString(),
    name: "",
    email: "",
    confirmationEmail: "",
    plan: "unknown",
    contractRef: null,
    requestedDate: null,
    orderDate: null,
    reason: null,
  };
}

export async function submitContractRequest(
  input: ContractRequestInput,
  ctx: {
    ipHash: string | null;
    userAgent: string | null;
    locale: string;
    honeypotTripped: boolean;
  },
  deps: Pick<ContractRequestDeps, "store" | "now" | "logger">,
): Promise<SubmitContractRequestResult> {
  const now = deps.now?.() ?? new Date();
  if (ctx.honeypotTripped) {
    return { receipt: decoyReceipt(input, now), processId: null };
  }

  const { row, created } = await deps.store.insertIfAbsent({
    type: input.type,
    kind: input.kind,
    name: input.name,
    email: input.email,
    confirmationEmail: input.confirmationEmail,
    planHint: input.plan,
    contractRef: input.contractRef,
    requestedDate: input.requestedDate,
    orderDate: input.orderDate,
    reason: input.reason,
    locale: ctx.locale,
    submittedAt: now,
    idempotencyKey: contractRequestIdempotencyKey(input, now),
    ipHash: ctx.ipHash,
    userAgent: ctx.userAgent,
    notes: input.extraordinaryWithoutReason
      ? EXTRAORDINARY_WITHOUT_REASON_NOTE
      : null,
  });

  if (!created) {
    return { receipt: genericRepeatReceipt(input, now), processId: null };
  }

  try {
    await deps.store.audit({
      action: "contract_request.declared",
      requestId: row.id,
      metadata: {
        type: row.type,
        kind: row.kind,
        reference: contractRequestReference(row.id),
        submittedAt: row.submittedAt.toISOString(),
      },
    });
  } catch (error) {
    // The row itself is the legal record; the audit line is secondary.
    deps.logger?.warn("contract_request.audit_failed", {
      id: row.id,
      message: error instanceof Error ? error.message : String(error),
    });
  }

  return {
    receipt: receiptFromRow(row, hadExtraordinaryWithoutReason(row)),
    processId: row.id,
  };
}

// ── Process ──

export function toMatchFacts(
  match: ContractEmailMatch,
  subscription: ContractSubscriptionFacts | null,
): ContractMatchFacts {
  return {
    role: match.role,
    ambiguous: match.ambiguous,
    paymentMethod: match.paymentMethod,
    subscription,
  };
}

/** Detailed outcome for the account inbox. */
export function outcomeForDecision(input: {
  type: ContractRequestType;
  decision: ContractRequestDecision | null;
  match: ContractEmailMatch | null;
  windowStatus: ContractWindowStatus | null;
  contractEndAt: Date | null;
  stripeActionOk: boolean;
  refundCalc: AnyRefundCalc | null;
  /** Short-notice case: Stripe schedule deferred (S1, Legal §9.1a). */
  deferred?: boolean;
}): ContractReceiptOutcome {
  const { decision } = input;
  if (input.type === "cancel") {
    if (!input.match || input.match.role === "none") {
      return { kind: "cancel_no_match" };
    }
    if (decision?.reviewReason === "extraordinary") {
      return {
        kind: "cancel_extraordinary",
        fallbackEndAt: input.stripeActionOk ? input.contractEndAt : null,
      };
    }
    if (
      (decision?.status === "processed" ||
        decision?.reviewReason === "yearly_refund_due") &&
      input.stripeActionOk &&
      input.contractEndAt
    ) {
      return {
        kind: "cancel_scheduled",
        endAt: input.contractEndAt,
        refundCents:
          decision.reviewReason === "yearly_refund_due"
            ? (input.refundCalc?.refundCents ?? null)
            : null,
        currency: input.refundCalc?.currency ?? null,
        ...(input.deferred ? { shortNotice: true } : {}),
      };
    }
    return { kind: "cancel_pending" };
  }
  if (!input.match || input.match.role === "none") {
    return { kind: "withdraw_no_match" };
  }
  if (input.windowStatus === "outside_window") return { kind: "withdraw_late" };
  if (
    decision?.stripeAction === "cancel_immediately" &&
    input.stripeActionOk &&
    input.contractEndAt
  ) {
    return {
      kind: "withdraw_ended",
      endAt: input.contractEndAt,
      refundCents: input.refundCalc?.refundCents ?? null,
      currency: input.refundCalc?.currency ?? null,
    };
  }
  return { kind: "withdraw_pending" };
}

export function appendNote(existing: string | null, line: string): string {
  return existing ? `${existing}\n${line}` : line;
}

type RetrievedSubscription = NonNullable<
  Awaited<ReturnType<ContractStripePort["retrieve"]>>
>;

export const idemKey = (id: string, action: string) =>
  `contract-request:${id}:${action}`;

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function retrieveSubscription(
  id: string,
  match: ContractEmailMatch,
  deps: ContractRequestDeps,
): Promise<{ subscription: RetrievedSubscription | null; failed: boolean }> {
  if (!match.stripeSubscriptionId || !deps.stripe) {
    return { subscription: null, failed: false };
  }
  try {
    return {
      subscription: await deps.stripe.retrieve(match.stripeSubscriptionId),
      failed: false,
    };
  } catch (error) {
    deps.logger?.warn("contract_request.stripe_retrieve_failed", {
      id,
      message: errorMessage(error),
    });
    return { subscription: null, failed: true };
  }
}

/**
 * Carry out the decision's Stripe step. `allowed` limits which actions this
 * caller may run: submit-time processing only gets the reversible schedules.
 */
export async function runStripeAction(input: {
  id: string;
  decision: ContractRequestDecision;
  subscription: RetrievedSubscription | null;
  allowed: readonly ContractRequestDecision["stripeAction"][];
  now: Date;
  deps: ContractRequestDeps;
  companionSubscriptionId?: string | null;
  companionMode?: StripeAccountMode | null;
}): Promise<{
  ok: boolean;
  /**
   * The Stripe step did not take effect. True for a thrown provider error and
   * for a skipped step (no subscription, no client, action not allowed).
   * Callers must read this flag, not a suffix on `stripeAction`.
   */
  failed: boolean;
  stripeAction: string | null;
  contractEndAt: Date | null;
  note: string | null;
}> {
  const { decision, subscription, deps, id } = input;
  let contractEndAt = decision.contractEndAt;
  const action = decision.stripeAction;
  if (action === "none" || action === "already_scheduled") {
    return {
      ok: true,
      failed: false,
      stripeAction: action,
      contractEndAt,
      note: null,
    };
  }
  const subId = subscription?.id ?? null;
  if (!subId || !deps.stripe || !input.allowed.includes(action)) {
    return {
      ok: false,
      failed: true,
      stripeAction: `${action}_skipped`,
      contractEndAt: null,
      note: `stripe ${action} skipped`,
    };
  }
  try {
    if (action === "set_cancel_at_period_end") {
      const res = await deps.stripe.setCancelAtPeriodEnd(
        subId,
        idemKey(id, "cancel_at_period_end"),
      );
      contractEndAt = res.endAt ?? contractEndAt;
    } else if (action === "set_cancel_at_date" && decision.cancelAt) {
      const res = await deps.stripe.setCancelAt(
        subId,
        decision.cancelAt,
        idemKey(id, "cancel_at"),
      );
      contractEndAt = res.endAt ?? contractEndAt;
    } else if (action === "cancel_immediately") {
      await deps.stripe.cancelNow(subId, idemKey(id, "cancel_now"));
      contractEndAt = input.now;
    }
    const companionId = input.companionSubscriptionId?.trim() || null;
    if (companionId && input.companionMode && companionId !== subId) {
      const companion = await settleCompanionStripeSubscription({
        requestId: id,
        action,
        subscriptionId: companionId,
        mode: input.companionMode,
        cancelAt: decision.cancelAt,
      });
      if (!companion.ok) {
        return {
          ok: false,
          failed: true,
          stripeAction: `${action}_failed`,
          contractEndAt: null,
          note: `stripe ${action} failed`,
        };
      }
    }
    return {
      ok: true,
      failed: false,
      stripeAction: action,
      contractEndAt,
      note: null,
    };
  } catch (error) {
    deps.logger?.error("contract_request.stripe_action_failed", {
      id,
      action,
      message: errorMessage(error),
    });
    return {
      ok: false,
      failed: true,
      stripeAction: `${action}_failed`,
      contractEndAt: null,
      note: `stripe ${action} failed`,
    };
  }
}

/** Calculated refund for ops — never executed here. */
export async function calculateRefundFor(input: {
  id: string;
  row: StoredContractRequest;
  decision: ContractRequestDecision;
  subscription: RetrievedSubscription | null;
  consentVersion: string | null;
  contractEndAt: Date | null;
  stripeOk: boolean;
  deps: ContractRequestDeps;
}): Promise<{ calc: AnyRefundCalc | null; note: string | null }> {
  const { decision, subscription, row, deps } = input;
  if (
    decision.reviewReason === "yearly_refund_due" &&
    subscription &&
    input.stripeOk &&
    input.contractEndAt
  ) {
    return {
      calc: calculateUnusedMonthsRefund({
        interval: subscription.interval,
        yearlyPriceCents: subscription.currentPeriodPriceCents,
        currency: subscription.currency,
        endAt: input.contractEndAt,
        paidThrough: subscription.periodEnd,
      }),
      note: null,
    };
  }
  if (
    decision.refundReviewRequired &&
    row.type === "withdraw" &&
    subscription &&
    deps.stripe
  ) {
    try {
      const payments = await deps.stripe.listPayments(subscription.id);
      return {
        calc: deps.calculateRefund({
          subscription,
          payments,
          receivedAt: row.submittedAt,
          consentVersion: input.consentVersion,
        }),
        note: null,
      };
    } catch (error) {
      deps.logger?.warn("contract_request.refund_calc_failed", {
        id: input.id,
        message: errorMessage(error),
      });
      return { calc: null, note: "refund calculation failed" };
    }
  }
  return { calc: null, note: null };
}

/** Receipt outcome while the irreversible step waits for ops. */
function pendingOutcome(
  type: ContractRequestType,
  match: ContractEmailMatch | null,
): ContractReceiptOutcome {
  const matched = Boolean(match && match.role !== "none");
  if (type === "cancel") {
    return matched
      ? { kind: "cancel_extraordinary", fallbackEndAt: null }
      : { kind: "cancel_no_match" };
  }
  return matched ? { kind: "withdraw_pending" } : { kind: "withdraw_no_match" };
}

function reviewReasonForMatch(match: ContractEmailMatch): string | null {
  if (match.role === "none") return "no_match";
  if (match.role === "member") return "non_owner";
  if (match.ambiguous) return "ambiguous_household";
  return null;
}

export async function processContractRequest(
  id: string,
  deps: ContractRequestDeps,
): Promise<void> {
  const now = deps.now?.() ?? new Date();
  const log = deps.logger;
  const row = await deps.store.findById(id);
  if (!row) return;
  // Idempotent: only fresh rows are processed.
  if (row.status !== "received") return;

  const mode = contractExecutionMode(row.type, row.kind);
  let match: ContractEmailMatch | null = null;
  let decision: ContractRequestDecision | null = null;
  let windowStatus: ContractWindowStatus | null = null;
  let contractEndAt: Date | null = null;
  let stripeAction: string | null = null;
  let stripeActionOk = true;
  let refundCalc: AnyRefundCalc | null = null;
  let stripeApplyAt: Date | null = null;
  let notes = row.notes;
  let status: ContractRequestStatus = "needs_review";

  try {
    match = await deps.store.matchEmail(row.email);

    if (mode === "ops_execute") {
      // Extraordinary cancellation / withdrawal: the declaration is already
      // effective (recorded at submit). Ending access + refund wait for the
      // ops identity check and a super_admin Execute — zero Stripe calls here.
      if (row.type === "withdraw" && match.role !== "none") {
        const consent = match.householdId
          ? await deps.store.latestConsent(match.householdId)
          : null;
        // Preliminary (checkout consent); Execute re-checks with Stripe.
        windowStatus = resolveWithdrawalWindowStatus(
          consent?.at ?? null,
          row.submittedAt,
        );
      } else if (row.type === "withdraw") {
        windowStatus = "unknown";
      }
      const blocker = reviewReasonForMatch(match);
      status = blocker ? "needs_review" : "pending_review";
      notes = appendNote(
        notes,
        blocker
          ? `review: ${blocker}`
          : "awaiting ops identity check + Execute (SLA 1 working day)",
      );
    } else {
      const retrieved = await retrieveSubscription(id, match, deps);
      if (retrieved.failed) notes = appendNote(notes, "stripe retrieve failed");
      const subscription = retrieved.subscription;

      decision = decideContractRequest({
        type: row.type,
        kind: row.kind,
        requestedDate: row.requestedDate,
        match: toMatchFacts(match, subscription),
        windowStatus: null,
        // Legal effect = submit time (§ 312k Abs. 4 S. 2 BGB).
        now: row.submittedAt,
      });
      status = decision.status;
      // S1: end inside the objection window → record it as effective now,
      // apply the Stripe schedule shortly before the end (deferred cron).
      // Single date source: Stripe's current_period_end (never a local date).
      const stripePeriodEnd = subscription?.periodEnd ?? null;
      stripeApplyAt =
        stripePeriodEnd &&
        decision.contractEndAt?.getTime() === stripePeriodEnd.getTime()
          ? deferredStripeApplyAt({
              stripeAction: decision.stripeAction,
              stripePeriodEnd,
              submittedAt: row.submittedAt,
              now,
            })
          : null;
      // Ordinary cancellation: only the reversible schedules run now.
      const run = stripeApplyAt
        ? {
            ok: true,
            stripeAction: deferredStripeAction(
              decision.stripeAction as DeferrableStripeAction,
            ),
            contractEndAt: stripePeriodEnd,
            note: `stripe schedule deferred to ${stripeApplyAt.toISOString()} (objection window)`,
          }
        : await runStripeAction({
            id,
            decision,
            subscription,
            allowed: ["set_cancel_at_period_end", "set_cancel_at_date"],
            now,
            deps,
            companionSubscriptionId: match.companionStripeSubscriptionId,
            companionMode: match.companionStripeMode,
          });
      stripeAction = run.stripeAction;
      stripeActionOk = run.ok;
      contractEndAt = run.contractEndAt;
      if (run.note) notes = appendNote(notes, run.note);
      if (!run.ok) status = "needs_review";

      const refund = await calculateRefundFor({
        id,
        row,
        decision,
        subscription,
        consentVersion: null,
        contractEndAt,
        stripeOk: stripeActionOk,
        deps,
      });
      refundCalc = refund.calc;
      if (refund.note) notes = appendNote(notes, refund.note);
      if (decision.reviewReason) {
        notes = appendNote(notes, `review: ${decision.reviewReason}`);
      }
    }
  } catch (error) {
    status = "needs_review";
    notes = appendNote(notes, "processing error — handle manually");
    log?.error("contract_request.process_failed", {
      id,
      message: errorMessage(error),
    });
  }

  await deps.store.update(id, {
    status,
    matchedUserId: match?.userId ?? null,
    matchedHouseholdId: match?.householdId ?? null,
    matchedSubscriptionId:
      match?.stripeSubscriptionId ?? match?.btcpayInvoiceId ?? null,
    matchedRole: match?.role ?? null,
    windowStatus,
    stripeAction,
    contractEndAt,
    refundReviewRequired: decision?.refundReviewRequired ?? false,
    refundAmountCents: refundCalc?.refundCents ?? null,
    refundCurrency: refundCalc?.currency ?? null,
    refundCalc,
    processedAt: status === "processed" ? now : null,
    stripeApplyAt,
    notes,
  });

  // Receipts (§ 312k Abs. 4 / § 356a Abs. 4): always, match or not.
  const receipt = receiptFromRow(row, hadExtraordinaryWithoutReason(row));
  const detailed =
    mode === "ops_execute"
      ? pendingOutcome(row.type, match)
      : outcomeForDecision({
          type: row.type,
          decision,
          match,
          windowStatus,
          contractEndAt,
          stripeActionOk,
          refundCalc,
          deferred: Boolean(stripeApplyAt),
        });
  // "Das war ich nicht" goes to the account inbox only, and only when the
  // e-mail belongs to an account.
  let objectionUrl: string | null = null;
  if (match && match.role !== "none") {
    try {
      objectionUrl = deps.objectionUrl?.(id, now) ?? null;
    } catch (error) {
      log?.error("contract_request.objection_link_failed", {
        id,
        message: errorMessage(error),
      });
    }
  }
  const sameInbox =
    row.confirmationEmail.trim().toLowerCase() ===
    row.email.trim().toLowerCase();
  const sent: ContractRequestPatch = {};
  const safeSend = async (
    to: string,
    outcome: ContractReceiptOutcome,
    link: string | null,
  ): Promise<boolean> => {
    try {
      return await deps.mail.sendReceipt({
        to,
        receipt,
        outcome,
        locale: row.locale,
        objectionUrl: link,
      });
    } catch (error) {
      log?.error("contract_request.receipt_send_failed", {
        id,
        message: errorMessage(error),
      });
      return false;
    }
  };
  if (sameInbox) {
    if (await safeSend(row.email, detailed, objectionUrl)) {
      sent.receiptEmailSentAt = now;
    }
  } else {
    // The confirmation address may belong to someone else: neutral
    // acknowledgement without contract data, no objection link.
    if (
      await safeSend(row.confirmationEmail, { kind: "see_account_email" }, null)
    ) {
      sent.receiptEmailSentAt = now;
    }
    if (await safeSend(row.email, detailed, objectionUrl)) {
      sent.accountEmailSentAt = now;
    }
  }

  try {
    const ok = await deps.mail.sendSupport({
      row: { ...row, status, notes },
      decision,
      match,
      windowStatus,
      contractEndAt,
      stripeAction,
      refundCalc,
    });
    if (ok) sent.supportEmailSentAt = now;
  } catch (error) {
    log?.error("contract_request.support_send_failed", {
      id,
      message: errorMessage(error),
    });
  }

  if (Object.keys(sent).length > 0) {
    await deps.store.update(id, sent);
  }
}

// Ops execute + customer objection live in ./contract-request-execution.ts
// (split for the god-file line cap).
