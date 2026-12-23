/** Client-safe ops queue contract for § 312k / § 356a declarations. */

import { z } from "zod";

import {
  berlinDayKey,
  berlinEndOfDay,
  CONTRACT_REQUEST_STATUSES,
  CONTRACT_WINDOW_STATUSES,
} from "@/lib/billing/contract-request-shared";

/** Queue filter: everything that still needs a person. */
export const OPS_CONTRACT_OPEN_STATUSES = [
  "received",
  "pending_review",
  "needs_review",
] as const;

/** Ops identity check + Execute SLA (Legal NOTES §9). */
export const CONTRACT_REQUEST_SLA_WORKING_DAYS = 1;
/** Refund deadline after receipt (§ 357 Abs. 1 BGB). */
export const CONTRACT_REFUND_DUE_DAYS = 14;

/**
 * End (Berlin) of the n-th working day (Mon–Fri) after the submit day.
 * Public holidays are not modelled — the chip is a reminder, not a clock.
 */
export function contractRequestSlaDueAt(
  submittedAt: Date,
  workingDays = CONTRACT_REQUEST_SLA_WORKING_DAYS,
): Date {
  const [y, m, d] = berlinDayKey(submittedAt).split("-").map(Number);
  const day = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
  let left = workingDays;
  while (left > 0) {
    day.setUTCDate(day.getUTCDate() + 1);
    const wd = day.getUTCDay();
    if (wd !== 0 && wd !== 6) left -= 1;
  }
  return berlinEndOfDay(
    day.getUTCFullYear(),
    day.getUTCMonth() + 1,
    day.getUTCDate(),
  );
}

export function contractRefundDueAt(submittedAt: Date): Date {
  return new Date(
    submittedAt.getTime() + CONTRACT_REFUND_DUE_DAYS * 24 * 60 * 60 * 1000,
  );
}

export const OPS_CONTRACT_REQUEST_TYPES = [
  "cancel",
  "withdraw",
  "account_deletion",
] as const;

export const opsContractRequestSearchSchema = z.object({
  status: z.enum([...CONTRACT_REQUEST_STATUSES, "open"]).optional(),
  type: z.enum(OPS_CONTRACT_REQUEST_TYPES).optional(),
  window: z.enum(CONTRACT_WINDOW_STATUSES).optional(),
  refund: z.enum(["due"]).optional(),
  q: z.string().trim().max(254).optional(),
  id: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export type OpsContractRequestSearch = z.output<
  typeof opsContractRequestSearchSchema
>;

export const opsContractRequestUpdateSchema = z
  .object({
    action: z.enum(["mark_processed", "note"]),
    note: z.string().trim().max(2000).optional(),
  })
  .refine((v) => v.action !== "note" || Boolean(v.note), {
    message: "Note text is required",
    path: ["note"],
  });

export type OpsContractRequestRow = {
  id: string;
  reference: string;
  type: string;
  kind: string;
  status: string;
  windowStatus: string | null;
  name: string;
  email: string;
  confirmationEmail: string;
  planHint: string | null;
  contractRef: string | null;
  requestedDate: string | null;
  orderDate: string | null;
  reason: string | null;
  submittedAt: string;
  matchedRole: string | null;
  matchedHouseholdId: string | null;
  matchedSubscriptionId: string | null;
  stripeSubscriptionUrl: string | null;
  stripeAction: string | null;
  contractEndAt: string | null;
  /** Deferred ordinary cancellation: Stripe schedule due at (S1). */
  stripeApplyAt: string | null;
  refundReviewRequired: boolean;
  refundAmountCents: number | null;
  refundCurrency: string | null;
  refundCalc: unknown;
  receiptEmailSentAt: string | null;
  accountEmailSentAt: string | null;
  supportEmailSentAt: string | null;
  processedAt: string | null;
  notes: string | null;
  objectedAt: string | null;
  objectionOutcome: string | null;
  executedAt: string | null;
  executedBy: string | null;
  /** Ops check + Execute due (1 working day). */
  slaDueAt: string;
  /** Refund deadline (14 days after receipt) when a refund is due. */
  refundDueAt: string | null;
  /** Passes the single Execute gate (`canExecuteContractRequest`). */
  executable: boolean;
};

/** Append-only note line: `[ISO] actor: text`. */
export function appendOpsContractNote(
  existing: string | null,
  actor: string,
  text: string,
  at: Date,
): string {
  const line = `[${at.toISOString()}] ${actor}: ${text.replace(/\s+/g, " ").trim()}`;
  return existing ? `${existing}\n${line}` : line;
}

export type OpsContractDigestRow = {
  status: string;
  submittedAt: Date;
  refundReviewRequired: boolean;
  objectedAt: Date | null;
};

export type OpsContractDigestCounts = {
  pendingReview: number;
  slaOverdue: number;
  refundDue: number;
};

/** Privacy-safe aggregate SLA counts for the bot digest. No refs, names, or emails. */
export function summarizeOpsContractDigest(
  rows: readonly OpsContractDigestRow[],
  now: Date,
): OpsContractDigestCounts {
  let pendingReview = 0;
  let slaOverdue = 0;
  let refundDue = 0;
  const nowMs = now.getTime();
  for (const row of rows) {
    if (
      row.status === "pending_review" ||
      row.status === "received" ||
      row.status === "needs_review"
    ) {
      pendingReview += 1;
      if (
        (row.status === "pending_review" || row.status === "received") &&
        !row.objectedAt &&
        contractRequestSlaDueAt(row.submittedAt).getTime() < nowMs
      ) {
        slaOverdue += 1;
      }
    }
    if (
      row.refundReviewRequired &&
      row.status !== "processed" &&
      row.status !== "rejected"
    ) {
      refundDue += 1;
    }
  }
  return { pendingReview, slaOverdue, refundDue };
}
