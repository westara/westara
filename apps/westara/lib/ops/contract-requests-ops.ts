import "server-only";

import { and, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { getStripeSecretKey } from "@/lib/billing/config";
import {
  type ContractRequestStatus,
  canExecuteContractRequest,
  contractRequestReference,
} from "@/lib/billing/contract-request-shared";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { contractRequests } from "@/lib/db/contract-requests-schema";
import { redactIbanLikeTokens } from "@/lib/observability/pii-redact-shared";
import {
  appendOpsContractNote,
  contractRefundDueAt,
  contractRequestSlaDueAt,
  OPS_CONTRACT_OPEN_STATUSES,
  type OpsContractDigestCounts,
  type OpsContractRequestRow,
  type OpsContractRequestSearch,
  summarizeOpsContractDigest,
} from "@/lib/ops/contract-requests-ops-shared";
import {
  buildStripeSubscriptionDashboardUrl,
  isStripeTestModeFromSecretKey,
} from "@/lib/ops/stripe-links-shared";

type Row = typeof contractRequests.$inferSelect;

function iso(d: Date | null): string | null {
  return d ? d.toISOString() : null;
}

function toOpsRow(r: Row): OpsContractRequestRow {
  return {
    id: r.id,
    reference: contractRequestReference(r.id),
    type: r.type,
    kind: r.kind,
    status: r.status,
    windowStatus: r.windowStatus,
    name: r.name,
    email: r.email,
    confirmationEmail: r.confirmationEmail,
    planHint: r.planHint,
    // A captain may write an IBAN or a card number into the reason. The
    // captain keeps the original text in their receipt; the ops copy and the
    // audit log do not carry it.
    contractRef: r.contractRef
      ? redactIbanLikeTokens(r.contractRef)
      : r.contractRef,
    requestedDate: r.requestedDate,
    orderDate: r.orderDate,
    reason: r.reason ? redactIbanLikeTokens(r.reason) : r.reason,
    submittedAt: r.submittedAt.toISOString(),
    matchedRole: r.matchedRole,
    matchedHouseholdId: r.matchedHouseholdId,
    matchedSubscriptionId: r.matchedSubscriptionId,
    stripeSubscriptionUrl: r.matchedSubscriptionId
      ? buildStripeSubscriptionDashboardUrl(
          r.matchedSubscriptionId,
          isStripeTestModeFromSecretKey(getStripeSecretKey()),
        )
      : null,
    stripeAction: r.stripeAction,
    contractEndAt: iso(r.contractEndAt),
    stripeApplyAt: iso(r.stripeApplyAt),
    refundReviewRequired: r.refundReviewRequired,
    refundAmountCents: r.refundAmountCents,
    refundCurrency: r.refundCurrency,
    refundCalc: r.refundCalc,
    receiptEmailSentAt: iso(r.receiptEmailSentAt),
    accountEmailSentAt: iso(r.accountEmailSentAt),
    supportEmailSentAt: iso(r.supportEmailSentAt),
    processedAt: iso(r.processedAt),
    notes: r.notes,
    objectedAt: iso(r.objectedAt),
    objectionOutcome: r.objectionOutcome,
    executedAt: iso(r.executedAt),
    executedBy: r.executedBy,
    slaDueAt: contractRequestSlaDueAt(r.submittedAt).toISOString(),
    refundDueAt:
      r.refundReviewRequired || r.type === "withdraw"
        ? contractRefundDueAt(r.submittedAt).toISOString()
        : null,
    executable: canExecuteContractRequest({
      status: r.status as ContractRequestStatus,
      objectedAt: r.objectedAt,
      executedAt: r.executedAt,
    }),
  };
}

export async function searchOpsContractRequests(
  filters: OpsContractRequestSearch,
): Promise<OpsContractRequestRow[]> {
  const where: SQL[] = [];
  if (filters.id) where.push(eq(contractRequests.id, filters.id));
  if (filters.status === "open") {
    where.push(
      inArray(contractRequests.status, [...OPS_CONTRACT_OPEN_STATUSES]),
    );
  } else if (filters.status) {
    where.push(eq(contractRequests.status, filters.status));
  }
  if (filters.type) where.push(eq(contractRequests.type, filters.type));
  if (filters.window) {
    where.push(eq(contractRequests.windowStatus, filters.window));
  }
  if (filters.refund === "due") {
    where.push(eq(contractRequests.refundReviewRequired, true));
  }
  if (filters.q) {
    const like = `%${filters.q.replace(/[%_]/g, "")}%`;
    const qMatch = or(
      ilike(contractRequests.email, like),
      ilike(contractRequests.confirmationEmail, like),
      ilike(contractRequests.name, like),
    );
    if (qMatch) where.push(qMatch);
  }
  const rows = await withServiceDb((db) =>
    db
      .select()
      .from(contractRequests)
      .where(where.length > 0 ? and(...where) : undefined)
      .orderBy(desc(contractRequests.submittedAt))
      .limit(filters.limit),
  );
  return rows.map(toOpsRow);
}

export async function updateOpsContractRequest(
  id: string,
  actorUserId: string,
  input: { action: "mark_processed" | "note"; note?: string },
): Promise<OpsContractRequestRow | null> {
  return withServiceDb(async (db) => {
    const [current] = await db
      .select()
      .from(contractRequests)
      .where(eq(contractRequests.id, id))
      .limit(1);
    if (!current) return null;
    const [actor] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, actorUserId))
      .limit(1);
    const actorLabel = actor?.email ?? actorUserId;
    const now = new Date();
    const text =
      input.action === "mark_processed"
        ? `marked processed${input.note ? ` — ${input.note}` : ""}`
        : (input.note ?? "");
    const [updated] = await db
      .update(contractRequests)
      .set({
        notes: appendOpsContractNote(current.notes, actorLabel, text, now),
        ...(input.action === "mark_processed"
          ? { status: "processed", processedAt: now }
          : {}),
        updatedAt: now,
      })
      .where(eq(contractRequests.id, id))
      .returning();
    return updated ? toOpsRow(updated) : null;
  });
}

/** Open § 312k / § 356a contract SLA counts for the bot digest. No PII. */
export async function loadOpsContractDigestCounts(
  now: Date,
): Promise<OpsContractDigestCounts> {
  const rows = await withServiceDb((db) =>
    db
      .select({
        status: contractRequests.status,
        submittedAt: contractRequests.submittedAt,
        refundReviewRequired: contractRequests.refundReviewRequired,
        objectedAt: contractRequests.objectedAt,
      })
      .from(contractRequests)
      .where(
        or(
          inArray(contractRequests.status, [...OPS_CONTRACT_OPEN_STATUSES]),
          eq(contractRequests.refundReviewRequired, true),
        ),
      ),
  );
  return summarizeOpsContractDigest(rows, now);
}
