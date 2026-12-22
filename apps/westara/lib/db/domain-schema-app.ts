import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { profiles } from "./auth-schema";
import { accounts } from "./domain-schema-accounts";
import { budgetTransactions } from "./domain-schema-budget";
import { importStatusEnum } from "./domain-schema-enums";
import { auditLogPolicies, userOwnedPolicies } from "./rls";

export const importJobs = pgTable(
  "import_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    status: importStatusEnum("status").notNull().default("pending"),
    rowsTotal: integer("rows_total").default(0),
    rowsImported: integer("rows_imported").default(0),
    errors: jsonb("errors").default([]),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [...userOwnedPolicies(t.userId)],
).enableRLS();

export const aiConversations = pgTable(
  "ai_conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    title: text("title"),
    messages: jsonb("messages").notNull().default([]),
    systemContext: text("system_context"),
    contextFingerprint: text("context_fingerprint"),
    contextMode: text("context_mode"),
    contextYear: integer("context_year"),
    contextMonth: integer("context_month"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [...userOwnedPolicies(t.userId)],
).enableRLS();

export const aiInsightsCache = pgTable(
  "ai_insights_cache",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    scope: text("scope").notNull(),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    dataFingerprint: text("data_fingerprint").notNull(),
    result: jsonb("result").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.userId, t.scope, t.year, t.month),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * Übersicht "Neu für dich" fact state (P3): seen / moved to its B1 line /
 * hidden for 14 days. Ids and timestamps only — no amounts, text or names.
 */
export const overviewInsightStates = pgTable(
  "overview_insight_states",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    scopeKey: text("scope_key").notNull(),
    factId: text("fact_id").notNull(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    movedAt: timestamp("moved_at", { withTimezone: true }),
    hiddenUntil: timestamp("hidden_until", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("overview_insight_states_user_scope_fact").on(
      t.userId,
      t.scopeKey,
      t.factId,
    ),
    index("overview_insight_states_user_updated_idx").on(t.userId, t.updatedAt),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

export const yearEndAum = pgTable(
  "year_end_aum",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    asOfDate: date("as_of_date").notNull(),
    totalAum: numeric("total_aum", { precision: 18, scale: 2 }).notNull(),
    stocksEur: numeric("stocks_eur", { precision: 18, scale: 2 }),
    btcEur: numeric("btc_eur", { precision: 18, scale: 2 }),
    cashEur: numeric("cash_eur", { precision: 18, scale: 2 }),
    taxRefundEur: numeric("tax_refund_eur", { precision: 18, scale: 2 }),
    btcWeightPct: numeric("btc_weight_pct", { precision: 8, scale: 4 }),
    notes: text("notes"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [unique().on(t.userId, t.year), ...userOwnedPolicies(t.userId)],
).enableRLS();

export const userFeedback = pgTable(
  "user_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    topic: text("topic").notNull(),
    body: text("body").notNull(),
    sentiment: text("sentiment").notNull(),
    pageUrl: text("page_url"),
    screenshotData: text("screenshot_data"),
    status: text("status").notNull().default("new"),
    internalNote: text("internal_note"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: uuid("resolved_by").references(() => profiles.id, {
      onDelete: "set null",
    }),
    /**
     * Reply wish. Null and false both mean no reply is planned.
     * LEGAL-REVIEW-PENDING — Legal is reviewing reply-wish storage.
     */
    replyRequested: boolean("reply_requested").default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [...userOwnedPolicies(t.userId)],
).enableRLS();

/**
 * Help & Learn guide thumbs (Ja / Eher nicht).
 * One row per captain per FAQ item_id — upsert on re-vote.
 * Not the free-text `user_feedback` inbox path.
 */
export const helpArticleVotes = pgTable(
  "help_article_votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    itemId: text("item_id").notNull(),
    value: text("value").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.userId, t.itemId),
    index("help_article_votes_item_value_idx").on(t.itemId, t.value),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * One dismiss per captain per public changelog release.
 * The sheet shows the newest LIVE release at most once.
 */
export const whatsNewDismissals = pgTable(
  "whats_new_dismissals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    releaseId: text("release_id").notNull(),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("whats_new_dismissals_user_release_uidx").on(t.userId, t.releaseId),
    check(
      "whats_new_dismissals_release_id_check",
      sql`char_length(${t.releaseId}) BETWEEN 1 AND 128 AND ${t.releaseId} ~ '^[a-z0-9][a-z0-9-]{0,127}$'`,
    ),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * One thumbs vote per captain per changelog bullet.
 * A later vote updates the same row. `comment` is the captain's text.
 */
export const whatsNewVotes = pgTable(
  "whats_new_votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    releaseId: text("release_id").notNull(),
    updateId: text("update_id").notNull(),
    value: text("value").notNull(),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("whats_new_votes_user_release_update_uidx").on(
      t.userId,
      t.releaseId,
      t.updateId,
    ),
    check("whats_new_votes_value_check", sql`${t.value} IN ('up', 'down')`),
    check(
      "whats_new_votes_release_id_check",
      sql`char_length(${t.releaseId}) BETWEEN 1 AND 128 AND ${t.releaseId} ~ '^[a-z0-9][a-z0-9-]{0,127}$'`,
    ),
    check(
      "whats_new_votes_update_id_check",
      sql`${t.updateId} ~ '^(neu|verbessert|behoben):[0-9]{1,4}$'`,
    ),
    check(
      "whats_new_votes_comment_check",
      sql`${t.comment} IS NULL OR (char_length(${t.comment}) BETWEEN 1 AND 500 AND ${t.comment} = btrim(${t.comment}))`,
    ),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * Optional product notes consent (education / news).
 * Not Radar alerts. Only `confirmed` may receive notes.
 */
export const emailConsent = pgTable(
  "email_consent",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    /**
     * Profile id kept after account deletion. Not a foreign key, so the
     * proof can outlive the user row.
     */
    retentionUserId: uuid("retention_user_id"),
    /**
     * Marketing consent. `product_notes` is the newsletter (privacy §21).
     * Migration 0094 allows only that value. A new purpose needs its own
     * checkbox sentence and a widened check, not a renamed row.
     */
    channel: text("channel").notNull().default("product_notes"),
    status: text("status").notNull().default("none"),
    consentVersion: text("consent_version").notNull(),
    locale: text("locale"),
    source: text("source"),
    optedInAt: timestamp("opted_in_at", { withTimezone: true }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    /** Withdrawal or account-deletion instant. Null while still subscribed. */
    endedAt: timestamp("ended_at", { withTimezone: true }),
    promptDismissedAt: timestamp("prompt_dismissed_at", { withTimezone: true }),
    emailAtConsent: text("email_at_consent"),
    confirmTokenHash: text("confirm_token_hash"),
    confirmTokenExpiresAt: timestamp("confirm_token_expires_at", {
      withTimezone: true,
    }),
    unsubscribeTokenHash: text("unsubscribe_token_hash"),
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
    /** Exact catalog checkbox sentence for the locale shown at opt-in. */
    checkboxText: text("checkbox_text"),
    /** `in_app_verified` | `account_verification` | `doi_mail`. Null until confirmed. */
    confirmMethod: text("confirm_method"),
    /** Privacy-policy version shown with the checkbox. */
    policyVersion: text("policy_version"),
    welcomeSentAt: timestamp("welcome_sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("email_consent_user_channel_uidx").on(t.userId, t.channel),
    uniqueIndex("email_consent_confirm_token_uidx")
      .on(t.confirmTokenHash)
      .where(sql`${t.confirmTokenHash} is not null`),
    uniqueIndex("email_consent_unsub_token_uidx")
      .on(t.unsubscribeTokenHash)
      .where(sql`${t.unsubscribeTokenHash} is not null`),
    index("email_consent_status_idx").on(t.channel, t.status),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

export const receivableTerms = pgTable(
  "receivable_terms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .unique()
      .references(() => accounts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    planKind: text("plan_kind").notNull().default("open"),
    instalment: numeric("instalment", { precision: 18, scale: 2 }),
    firstDue: date("first_due"),
    dueDate: date("due_date"),
    interestRatePa: numeric("interest_rate_pa", { precision: 7, scale: 4 }),
    /** Borrower match hint. Leftover plaintext or `enc:book:v1:`. Unused in MVP. */
    matchKey: text("match_key"),
    closedReason: text("closed_reason"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("receivable_terms_user_idx").on(t.userId),
    check(
      "receivable_terms_plan_kind_check",
      sql`${t.planKind} in ('one_off', 'monthly', 'open')`,
    ),
    check(
      "receivable_terms_closed_reason_check",
      sql`${t.closedReason} is null or ${t.closedReason} in ('repaid', 'forgiven', 'written_off')`,
    ),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

export const receivableEvents = pgTable(
  "receivable_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    date: date("date").notNull(),
    budgetTransactionId: uuid("budget_transaction_id").references(
      () => budgetTransactions.id,
      { onDelete: "set null" },
    ),
    source: text("source").notNull().default("user"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("receivable_events_account_date_idx").on(t.accountId, t.date),
    index("receivable_events_user_idx").on(t.userId),
    check(
      "receivable_events_kind_check",
      sql`${t.kind} in ('payout', 'repayment', 'interest', 'forgiveness', 'write_off', 'adjustment')`,
    ),
    check(
      "receivable_events_source_check",
      sql`${t.source} in ('user', 'suggest_confirmed')`,
    ),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

export const receivableMatchRejects = pgTable(
  "receivable_match_rejects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    budgetTransactionId: uuid("budget_transaction_id")
      .notNull()
      .references(() => budgetTransactions.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("receivable_match_rejects_pair_unique").on(
      t.accountId,
      t.budgetTransactionId,
    ),
    index("receivable_match_rejects_user_idx").on(t.userId),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    userId: uuid("user_id").references(() => profiles.id),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [...auditLogPolicies(t.userId)],
).enableRLS();
