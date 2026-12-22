import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Public § 312k cancellation / § 356a withdrawal declarations.
 * Service/owner connection only (PII, cross-tenant). No FK to households so a
 * declaration survives household deletion — it is a legal record.
 */
export const contractRequests = pgTable(
  "contract_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** cancel | withdraw | account_deletion (ops refund entry) */
    type: text("type").notNull(),
    /** ordinary | extraordinary (withdraw rows use ordinary) */
    kind: text("kind").notNull().default("ordinary"),
    name: text("name").notNull(),
    /** Account e-mail as entered (identification). */
    email: text("email").notNull(),
    /** Where the receipt goes (defaults to `email`). */
    confirmationEmail: text("confirmation_email").notNull(),
    /** solo | family | unknown — as entered. */
    planHint: text("plan_hint"),
    contractRef: text("contract_ref"),
    /** Withdrawal only: optional order date as entered (YYYY-MM-DD). */
    orderDate: text("order_date"),
    /** Desired end date (YYYY-MM-DD). Null = next possible date. */
    requestedDate: text("requested_date"),
    reason: text("reason"),
    locale: text("locale").notNull().default("de"),
    submittedAt: timestamp("submitted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
    /** sha256(type|kind|email|date|berlin-day) — repeats collapse onto one row. */
    idempotencyKey: text("idempotency_key").notNull(),
    matchedUserId: uuid("matched_user_id"),
    matchedHouseholdId: uuid("matched_household_id"),
    matchedSubscriptionId: text("matched_subscription_id"),
    /** owner | member | none */
    matchedRole: text("matched_role"),
    /** within | outside_window | unknown (withdraw only) */
    windowStatus: text("window_status"),
    /** received | pending_review | processed | needs_review | objected | rejected */
    status: text("status").notNull().default("received"),
    stripeAction: text("stripe_action"),
    /** Known contract end (period end, or immediate end on withdrawal). */
    contractEndAt: timestamp("contract_end_at", { withTimezone: true }),
    refundReviewRequired: boolean("refund_review_required")
      .notNull()
      .default(false),
    /** Calculated refund for ops (never auto-executed). */
    refundAmountCents: integer("refund_amount_cents"),
    refundCurrency: text("refund_currency"),
    refundCalc: jsonb("refund_calc"),
    /** Receipt to `confirmation_email`. */
    receiptEmailSentAt: timestamp("receipt_email_sent_at", {
      withTimezone: true,
    }),
    /** Copy to the account e-mail when it differs (anti-abuse). */
    accountEmailSentAt: timestamp("account_email_sent_at", {
      withTimezone: true,
    }),
    supportEmailSentAt: timestamp("support_email_sent_at", {
      withTimezone: true,
    }),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    /** First use of the signed "Das war ich nicht" link (single use). */
    objectedAt: timestamp("objected_at", { withTimezone: true }),
    /** reverted | blocked | needs_ops */
    objectionOutcome: text("objection_outcome"),
    /** Atomic Execute claim (ops, super_admin). */
    executionClaimedAt: timestamp("execution_claimed_at", {
      withTimezone: true,
    }),
    /** Irreversible step done (ops Execute). Idempotency anchor. */
    executedAt: timestamp("executed_at", { withTimezone: true }),
    executedBy: uuid("executed_by"),
    /**
     * Deferred ordinary cancellation (S1): when the Stripe schedule is due.
     * Set while `stripe_action` is `deferred_*`; cleared once applied/reverted.
     */
    stripeApplyAt: timestamp("stripe_apply_at", { withTimezone: true }),
    notes: text("notes"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("contract_requests_idempotency_key_uidx").on(t.idempotencyKey),
    index("contract_requests_status_submitted_idx").on(t.status, t.submittedAt),
    index("contract_requests_email_idx").on(t.email),
    index("contract_requests_stripe_apply_idx")
      .on(t.stripeApplyAt)
      .where(sql`${t.stripeApplyAt} IS NOT NULL`),
  ],
);
