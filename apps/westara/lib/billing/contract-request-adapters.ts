/**
 * Production adapters for the contract-request pipeline: Postgres (service
 * connection), Stripe (ids come from DB rows / env — nothing hard-coded, so a
 * Stripe account move only remaps data), and Resend.
 */
import "server-only";

import { CONTRACT_ACTION_OBJECTION_PATH } from "@captain/marketing-shared";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { resolvePublicEmailAssetOrigin } from "@/lib/auth/email-provider-shared";
import { isStripeConfigured } from "@/lib/billing/config";
import {
  contractObjectionExpiry,
  createContractObjectionToken,
} from "@/lib/billing/contract-objection-token";
import { calculateWithdrawalRefund } from "@/lib/billing/contract-refund-shared";
import { contractEmailStripeIds } from "@/lib/billing/contract-request-companion";
import {
  buildContractLateRefundNoticeEmail,
  buildContractRequestReceiptEmail,
  buildContractRequestSupportEmail,
  type ContractRequestEmailCopy,
} from "@/lib/billing/contract-request-email-shared";
import type {
  ContractEmailMatch,
  ContractMailPort,
  ContractRequestDeps,
  ContractRequestPatch,
  ContractRequestStorePort,
  NewContractRequest,
  StoredContractRequest,
} from "@/lib/billing/contract-request-service";
import {
  CONTRACT_PLAN_HINTS,
  type ContractPlanHint,
  type ContractRequestKind,
  type ContractRequestStatus,
  type ContractRequestType,
  contractRequestReference,
} from "@/lib/billing/contract-request-shared";
import {
  createContractStripePort,
  stripeSubscriptionFacts,
} from "@/lib/billing/contract-request-stripe";
import { getStripeClient, stripeIdMode } from "@/lib/billing/stripe-client";
import {
  resolveStripeAccountMode,
  StripeModeConfigError,
  StripeModeNotConfiguredError,
  StripeModeNotLoadedError,
} from "@/lib/billing/stripe-mode";
import type { StripeAccountMode } from "@/lib/billing/stripe-mode-shared";
import { isSaasPlanId } from "@/lib/billing/subscriptions-shared";
import { WITHDRAWAL_CONSENT_AUDIT_ACTION } from "@/lib/billing/withdrawal-consent-audit";
import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import { withOwnerDb, withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { contractRequests } from "@/lib/db/contract-requests-schema";
import { auditLog, householdMembers, households } from "@/lib/db/domain-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { resolveEmailLegalFooter } from "@/lib/email/email-legal-footer";
import { sendCaptainEmail } from "@/lib/email/resend-client";
import { authSecret } from "@/lib/env";
import { productMessagesForLocale } from "@/lib/i18n/product-messages-shared";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";
import { getResolvedLegalOperator } from "@/lib/ops/legal-operator-store";

/** Ops inbox for new declarations; also the withdrawal contact. */
export const CONTRACT_REQUEST_SUPPORT_INBOX = "support@westara.io";

/** Active account when one is loaded. Unset mode picks no Stripe id. */
function contractStripeMode(): StripeAccountMode | null {
  try {
    return stripeIdMode();
  } catch (error) {
    if (
      error instanceof StripeModeNotConfiguredError ||
      error instanceof StripeModeNotLoadedError
    ) {
      return null;
    }
    throw error;
  }
}

function contractStripePortUnavailable(error: unknown): boolean {
  return (
    error instanceof StripeModeNotConfiguredError ||
    error instanceof StripeModeNotLoadedError ||
    error instanceof StripeModeConfigError
  );
}

type Row = typeof contractRequests.$inferSelect;

function planHint(value: string | null): ContractPlanHint | null {
  return (CONTRACT_PLAN_HINTS as readonly string[]).includes(value ?? "")
    ? (value as ContractPlanHint)
    : null;
}

function toStored(row: Row): StoredContractRequest {
  return {
    id: row.id,
    type: row.type as ContractRequestType,
    kind: row.kind as ContractRequestKind,
    name: row.name,
    email: row.email,
    confirmationEmail: row.confirmationEmail,
    planHint: planHint(row.planHint),
    contractRef: row.contractRef,
    requestedDate: row.requestedDate,
    orderDate: row.orderDate,
    reason: row.reason,
    locale: row.locale,
    submittedAt: row.submittedAt,
    status: row.status as ContractRequestStatus,
    notes: row.notes,
    matchedSubscriptionId: row.matchedSubscriptionId,
    stripeAction: row.stripeAction,
    refundAmountCents: row.refundAmountCents,
    objectedAt: row.objectedAt,
    executedAt: row.executedAt,
    contractEndAt: row.contractEndAt,
    stripeApplyAt: row.stripeApplyAt,
    executionClaimedAt: row.executionClaimedAt,
    refundCalc: (row.refundCalc as StoredContractRequest["refundCalc"]) ?? null,
  };
}

/** A deferred-apply claim older than this is treated as crashed. */
export const DEFERRED_APPLY_STALE_CLAIM_MS = 10 * 60 * 1000;

export const contractRequestDbStore: ContractRequestStorePort = {
  async insertIfAbsent(input: NewContractRequest) {
    return withServiceDb(async (db) => {
      const [inserted] = await db
        .insert(contractRequests)
        .values({
          type: input.type,
          kind: input.kind,
          name: input.name,
          email: input.email,
          confirmationEmail: input.confirmationEmail,
          planHint: input.planHint,
          contractRef: input.contractRef,
          requestedDate: input.requestedDate,
          orderDate: input.orderDate,
          reason: input.reason,
          locale: input.locale,
          submittedAt: input.submittedAt,
          idempotencyKey: input.idempotencyKey,
          ipHash: input.ipHash,
          userAgent: input.userAgent,
          notes: input.notes,
        })
        .onConflictDoNothing({ target: contractRequests.idempotencyKey })
        .returning();
      if (inserted) return { row: toStored(inserted), created: true };
      const [existing] = await db
        .select()
        .from(contractRequests)
        .where(eq(contractRequests.idempotencyKey, input.idempotencyKey))
        .limit(1);
      if (!existing) throw new Error("CONTRACT_REQUEST_INSERT_FAILED");
      return { row: toStored(existing), created: false };
    });
  },

  async findById(id) {
    const [row] = await withServiceDb((db) =>
      db
        .select()
        .from(contractRequests)
        .where(eq(contractRequests.id, id))
        .limit(1),
    );
    return row ? toStored(row) : null;
  },

  async update(id, patch: ContractRequestPatch) {
    await withServiceDb((db) =>
      db
        .update(contractRequests)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(contractRequests.id, id)),
    );
  },

  async matchEmail(email): Promise<ContractEmailMatch> {
    const none: ContractEmailMatch = {
      role: "none",
      userId: null,
      householdId: null,
      ambiguous: false,
      paymentMethod: null,
      stripeSubscriptionId: null,
      btcpayInvoiceId: null,
    };
    return withServiceDb(async (db) => {
      const [user] = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = ${email.trim().toLowerCase()}`)
        .limit(1);
      if (!user) return none;

      const owned = await db
        .select({ id: households.id })
        .from(households)
        .where(eq(households.ownerId, user.id));

      if (owned.length > 0) {
        const billing = await db
          .select({
            householdId: householdBilling.householdId,
            planId: householdBilling.planId,
            paymentMethod: householdBilling.paymentMethod,
            stripeSubscriptionId: householdBilling.stripeSubscriptionId,
            stripeSubscriptionIdSandbox:
              householdBilling.stripeSubscriptionIdSandbox,
            btcpayInvoiceId: householdBilling.btcpayInvoiceId,
          })
          .from(householdBilling)
          .where(
            inArray(
              householdBilling.householdId,
              owned.map((h) => h.id),
            ),
          );
        const paid = billing.filter(
          (b) =>
            isSaasPlanId(b.planId) &&
            (Boolean(b.stripeSubscriptionId?.trim()) ||
              Boolean(b.stripeSubscriptionIdSandbox?.trim()) ||
              b.paymentMethod === "btcpay"),
        );
        const pick = paid[0] ?? null;
        const ids = contractEmailStripeIds({
          mode: contractStripeMode(),
          stripeSubscriptionId: pick?.stripeSubscriptionId ?? null,
          stripeSubscriptionIdSandbox:
            pick?.stripeSubscriptionIdSandbox ?? null,
        });
        const hasStripe = Boolean(
          pick?.stripeSubscriptionId?.trim() ||
            pick?.stripeSubscriptionIdSandbox?.trim(),
        );
        return {
          role: "owner",
          userId: user.id,
          householdId: pick?.householdId ?? owned[0]?.id ?? null,
          ambiguous: paid.length > 1,
          paymentMethod:
            pick?.paymentMethod === "stripe" || pick?.paymentMethod === "btcpay"
              ? pick.paymentMethod
              : hasStripe
                ? "stripe"
                : null,
          stripeSubscriptionId: ids.stripeSubscriptionId,
          companionStripeSubscriptionId: ids.companionStripeSubscriptionId,
          companionStripeMode: ids.companionStripeMode,
          btcpayInvoiceId: pick?.btcpayInvoiceId ?? null,
        };
      }

      const [member] = await db
        .select({ householdId: householdMembers.householdId })
        .from(householdMembers)
        .where(eq(householdMembers.userId, user.id))
        .limit(1);
      if (member) {
        return {
          ...none,
          role: "member",
          userId: user.id,
          householdId: member.householdId,
        };
      }
      return { ...none, userId: user.id };
    });
  },

  async claimExecution(id, actorUserId, at) {
    const [row] = await withServiceDb((db) =>
      db
        .update(contractRequests)
        .set({ executionClaimedAt: at, executedBy: actorUserId, updatedAt: at })
        .where(
          and(
            eq(contractRequests.id, id),
            eq(contractRequests.status, "pending_review"),
            isNull(contractRequests.objectedAt),
            isNull(contractRequests.executedAt),
            isNull(contractRequests.executionClaimedAt),
          ),
        )
        .returning(),
    );
    return row ? toStored(row) : null;
  },

  async recordObjection(id, at) {
    const rows = await withServiceDb((db) =>
      db
        .update(contractRequests)
        .set({ objectedAt: at, updatedAt: at })
        .where(
          and(eq(contractRequests.id, id), isNull(contractRequests.objectedAt)),
        )
        .returning({ id: contractRequests.id }),
    );
    return rows.length > 0;
  },

  async updateIfNotObjected(id, patch: ContractRequestPatch) {
    const rows = await withServiceDb((db) =>
      db
        .update(contractRequests)
        .set({ ...patch, updatedAt: new Date() })
        .where(
          and(eq(contractRequests.id, id), isNull(contractRequests.objectedAt)),
        )
        .returning({ id: contractRequests.id }),
    );
    return rows.length > 0;
  },

  async listDeferredDue(now, limit) {
    const rows = await withServiceDb((db) =>
      db
        .select()
        .from(contractRequests)
        .where(
          and(
            isNotNull(contractRequests.stripeApplyAt),
            lte(contractRequests.stripeApplyAt, now),
            like(contractRequests.stripeAction, "deferred\\_%"),
            isNull(contractRequests.objectedAt),
          ),
        )
        .orderBy(asc(contractRequests.stripeApplyAt))
        .limit(limit),
    );
    return rows.map(toStored);
  },

  async claimDeferredApply(id, at) {
    const stale = new Date(at.getTime() - DEFERRED_APPLY_STALE_CLAIM_MS);
    const [row] = await withServiceDb((db) =>
      db
        .update(contractRequests)
        .set({ executionClaimedAt: at, updatedAt: at })
        .where(
          and(
            eq(contractRequests.id, id),
            isNotNull(contractRequests.stripeApplyAt),
            like(contractRequests.stripeAction, "deferred\\_%"),
            isNull(contractRequests.objectedAt),
            or(
              isNull(contractRequests.executionClaimedAt),
              lt(contractRequests.executionClaimedAt, stale),
            ),
          ),
        )
        .returning(),
    );
    return row ? toStored(row) : null;
  },

  async findLateRefundCandidates(subscriptionId) {
    const rows = await withServiceDb((db) =>
      db
        .select()
        .from(contractRequests)
        .where(
          and(
            eq(contractRequests.type, "cancel"),
            eq(contractRequests.matchedSubscriptionId, subscriptionId),
            isNotNull(contractRequests.stripeApplyAt),
            isNotNull(contractRequests.contractEndAt),
            isNull(contractRequests.objectedAt),
          ),
        )
        .orderBy(asc(contractRequests.contractEndAt))
        .limit(10),
    );
    return rows.map(toStored);
  },

  async audit({ action, requestId, actorUserId, metadata }) {
    await withOwnerDb((db) =>
      db.insert(auditLog).values({
        userId: actorUserId ?? null,
        action,
        entityType: "contract_request",
        entityId: requestId,
        metadata: metadata ?? {},
      }),
    );
  },

  async latestConsent(householdId) {
    const [row] = await withServiceDb((db) =>
      db
        .select({ createdAt: auditLog.createdAt, metadata: auditLog.metadata })
        .from(auditLog)
        .where(
          and(
            eq(auditLog.action, WITHDRAWAL_CONSENT_AUDIT_ACTION),
            eq(auditLog.entityId, householdId),
          ),
        )
        .orderBy(desc(auditLog.createdAt))
        .limit(1),
    );
    if (!row) return null;
    const meta = (row.metadata ?? {}) as Record<string, unknown>;
    return {
      at: row.createdAt,
      version:
        typeof meta.consentVersion === "string" ? meta.consentVersion : null,
    };
  },
};

// ── Stripe ── (see contract-request-stripe.ts)

export { createContractStripePort, stripeSubscriptionFacts };

// ── Mail ──

function copyFor(locale: string): ContractRequestEmailCopy {
  return productMessagesForLocale(locale)
    .contractRequests as unknown as ContractRequestEmailCopy;
}

function assetOrigin(): string {
  return resolvePublicEmailAssetOrigin({
    nextAuthUrl: process.env.NEXTAUTH_URL,
    authUrl: process.env.AUTH_URL,
  });
}

async function receiptFrame(locale: string) {
  const [{ operator }, footer] = await Promise.all([
    getResolvedLegalOperator(),
    resolveEmailLegalFooter({ locale }),
  ]);
  const providerLine = [
    operator.operatorName,
    operator.addressLines.join(", "),
    CONTRACT_REQUEST_SUPPORT_INBOX,
  ]
    .filter(Boolean)
    .join(", ");
  return { footer, providerLine };
}

export const contractRequestMailer: ContractMailPort = {
  async sendLateRefundNotice(input) {
    const { footer, providerLine } = await receiptFrame(input.locale);
    const mail = buildContractLateRefundNoticeEmail({
      name: input.name,
      reference: contractRequestReference(input.requestId),
      contractEndAt: input.contractEndAt,
      amountCents: input.amountCents,
      currency: input.currency,
      copy: copyFor(input.locale),
      locale: input.locale,
      assetOrigin: assetOrigin(),
      providerLine,
      legalFooterHtml: footer.html,
      legalFooterText: footer.text,
    });
    const result = await sendCaptainEmail({
      to: input.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      replyTo: CONTRACT_REQUEST_SUPPORT_INBOX,
    });
    if (!result.ok) {
      logger.error("contract_request.late_refund_notice_failed", {
        id: input.requestId,
        error: result.error,
      });
    }
    return result.ok;
  },

  async sendReceipt({ to, receipt, outcome, locale, objectionUrl }) {
    const { footer, providerLine } = await receiptFrame(locale);
    const mail = buildContractRequestReceiptEmail({
      receipt,
      outcome,
      copy: copyFor(locale),
      locale,
      assetOrigin: assetOrigin(),
      providerLine,
      legalFooterHtml: footer.html,
      legalFooterText: footer.text,
      objectionUrl: objectionUrl ?? null,
    });
    const result = await sendCaptainEmail({
      to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      replyTo: CONTRACT_REQUEST_SUPPORT_INBOX,
    });
    if (!result.ok) {
      logger.error("contract_request.receipt_email_failed", {
        reference: receipt.reference,
        error: result.error,
      });
    }
    return result.ok;
  },

  async sendSupport({
    row,
    decision,
    match,
    windowStatus,
    contractEndAt,
    stripeAction,
    refundCalc,
  }) {
    const origin = assetOrigin();
    const mail = buildContractRequestSupportEmail({
      requestId: row.id,
      reference: contractRequestReference(row.id),
      type: row.type,
      kind: row.kind,
      status: row.status,
      windowStatus,
      name: row.name,
      email: row.email,
      confirmationEmail: row.confirmationEmail,
      planHint: row.planHint,
      contractRef: row.contractRef,
      requestedDate: row.requestedDate,
      orderDate: row.orderDate,
      reason: row.reason,
      submittedAt: row.submittedAt.toISOString(),
      refundCalc: refundCalc
        ? `${(refundCalc.refundCents / 100).toFixed(2)} ${refundCalc.currency ?? ""} (${refundCalc.method})`
        : null,
      matchedRole: match?.role ?? null,
      matchedHouseholdId: match?.householdId ?? null,
      matchedSubscriptionId:
        match?.stripeSubscriptionId ?? match?.btcpayInvoiceId ?? null,
      stripeAction,
      reviewReason: decision?.reviewReason ?? null,
      refundReviewRequired: decision?.refundReviewRequired ?? false,
      contractEndAt: contractEndAt?.toISOString() ?? null,
      opsUrl: `${origin}/ops/contracts?id=${encodeURIComponent(row.id)}`,
      assetOrigin: origin,
    });
    const result = await sendCaptainEmail({
      to: CONTRACT_REQUEST_SUPPORT_INBOX,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    });
    return result.ok;
  },
};

export async function productionContractRequestDeps(): Promise<ContractRequestDeps> {
  let stripe: ContractRequestDeps["stripe"] = null;
  try {
    await resolveStripeAccountMode();
    if (isStripeConfigured()) {
      stripe = createContractStripePort(getStripeClient());
    }
  } catch (error) {
    if (!contractStripePortUnavailable(error)) throw error;
  }
  return {
    store: contractRequestDbStore,
    stripe,
    mail: contractRequestMailer,
    objectionUrl: (requestId, issuedAt) => {
      const token = createContractObjectionToken(
        requestId,
        contractObjectionExpiry(issuedAt),
        authSecret(),
      );
      return `${assetOrigin()}${CONTRACT_ACTION_OBJECTION_PATH}?token=${encodeURIComponent(token)}`;
    },
    calculateRefund: ({ subscription, payments, receivedAt, consentVersion }) =>
      calculateWithdrawalRefund({
        payments,
        currentPeriodPriceCents: subscription.currentPeriodPriceCents,
        currentPeriodStart: subscription.currentPeriodStart,
        currentPeriodEnd: subscription.periodEnd,
        paidServiceStart: subscription.trialEnd ?? subscription.startedAt,
        receivedAt,
        consentVersion,
      }),
    logger,
    alert: (event, meta) => {
      reportException(new Error(event), {
        route: "billing/contract-requests",
        tags: { alert: event },
        extras: meta,
      });
    },
  };
}

/**
 * Account deletion cancels the Stripe subscription immediately (unchanged).
 * Since 2026-09-27: yearly plans get unused full months refunded, monthly
 * plans nothing. Queue a calculated refund entry for ops — never auto-refund.
 * Best-effort: must not block the household purge.
 */
export async function queueAccountDeletionRefund(input: {
  householdId: string;
  subscription: ReturnType<typeof stripeSubscriptionFacts>;
  cancelledAt: Date;
}): Promise<void> {
  const { calculateUnusedMonthsRefund } = await import(
    "@/lib/billing/contract-refund-shared"
  );
  const calc = calculateUnusedMonthsRefund({
    interval: input.subscription.interval,
    yearlyPriceCents: input.subscription.currentPeriodPriceCents,
    currency: input.subscription.currency,
    endAt: input.cancelledAt,
    paidThrough: input.subscription.periodEnd,
  });
  if (!calc) return; // monthly: nothing to refund
  try {
    const [owner] = await withServiceDb((db) =>
      db
        .select({ email: users.email, name: users.name })
        .from(households)
        .innerJoin(users, eq(users.id, households.ownerId))
        .where(eq(households.id, input.householdId))
        .limit(1),
    );
    const email = owner?.email?.trim().toLowerCase() ?? "unknown@invalid";
    const { createHash } = await import("node:crypto");
    await withServiceDb((db) =>
      db
        .insert(contractRequests)
        .values({
          type: "account_deletion",
          kind: "ordinary",
          name: givenDisplayName(owner?.name) || email,
          email,
          confirmationEmail: email,
          locale: "de",
          submittedAt: input.cancelledAt,
          idempotencyKey: createHash("sha256")
            .update(
              `account_deletion|${input.householdId}|${input.subscription.id}`,
            )
            .digest("hex"),
          matchedHouseholdId: input.householdId,
          matchedSubscriptionId: input.subscription.id,
          matchedRole: "owner",
          status: calc.refundCents > 0 ? "needs_review" : "processed",
          stripeAction: "cancel_immediately_account_deletion",
          contractEndAt: input.cancelledAt,
          refundReviewRequired: calc.refundCents > 0,
          refundAmountCents: calc.refundCents,
          refundCurrency: calc.currency,
          refundCalc: calc,
          processedAt: calc.refundCents > 0 ? null : input.cancelledAt,
          notes:
            "account deletion: yearly plan — unused full months refund (calculated only)",
        })
        .onConflictDoNothing({ target: contractRequests.idempotencyKey }),
    );
  } catch (error) {
    logger.warn("contract_request.account_deletion_refund_queue_failed", {
      householdId: input.householdId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
