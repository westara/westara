import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  date,
  foreignKey,
  index,
  integer,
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
import { userOwnedPolicies } from "./rls";

/**
 * Bank statement integrity batches ("Statement check").
 * opening + Σ signed txs ≈ closing — distinct from Actuals duplicate reconcile.
 */
export const accountStatements = pgTable(
  "account_statements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    accountId: uuid("account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    periodStart: date("period_start"),
    periodEnd: date("period_end"),
    openingBalance: numeric("opening_balance", { precision: 18, scale: 2 }),
    closingBalance: numeric("closing_balance", { precision: 18, scale: 2 }),
    currency: char("currency", { length: 3 }).notNull().default("EUR"),
    /** camt | csv | csv_manual | ais | manual */
    source: text("source").notNull(),
    /** balanced | gap | unknown */
    integrityStatus: text("integrity_status").notNull(),
    integrityDelta: numeric("integrity_delta", { precision: 18, scale: 2 })
      .notNull()
      .default("0"),
    signedTxSum: numeric("signed_tx_sum", { precision: 18, scale: 2 }),
    txCount: integer("tx_count").notNull().default(0),
    iban: text("iban"),
    multiStatement: boolean("multi_statement").notNull().default(false),
    fileLabel: text("file_label"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("account_statements_user_created_idx").on(t.userId, t.createdAt),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * Person-owned obligation overlay on Actuals.
 * Detection is a proposal; dossier fields are user-typed.
 */
export const householdContracts = pgTable(
  "household_contracts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull().default(""),
    category: text("category"),
    lastAmount: numeric("last_amount", { precision: 18, scale: 2 }),
    currency: char("currency", { length: 3 }).notNull().default("EUR"),
    cadence: text("cadence").notNull().default("monthly"),
    source: text("source").notNull().default("user"),
    confidence: numeric("confidence", { precision: 4, scale: 3 }),
    status: text("status").notNull().default("active"),
    rejectKey: text("reject_key"),
    kind: text("kind"),
    startDate: date("start_date"),
    minimumTermUntil: date("minimum_term_until"),
    noticePeriodDays: integer("notice_period_days"),
    noticeBy: date("notice_by"),
    nextRenewal: date("next_renewal"),
    /** IBAN-class — leftover plaintext or `enc:book:v1:`. Never log raw. */
    customerNumber: text("customer_number"),
    paymentAccountId: uuid("payment_account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    /** Loan account this installment belongs to — not the paying Giro. */
    linkedLoanAccountId: uuid("linked_loan_account_id").references(
      () => accounts.id,
      { onDelete: "set null" },
    ),
    /** Free text — leftover plaintext or `enc:book:v1:` (may hold a number). */
    notes: text("notes"),
    legalObligation: boolean("legal_obligation"),
    monthlyEquivalent: numeric("monthly_equivalent", {
      precision: 18,
      scale: 2,
    }),
    /** Last notice-by reminder email — once per 14-day window. */
    noticeReminderSentAt: timestamp("notice_reminder_sent_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    ...userOwnedPolicies(t.userId),
    index("household_contracts_user_status_idx").on(t.userId, t.status),
    index("household_contracts_user_reject_key_idx")
      .on(t.userId, t.rejectKey)
      .where(sql`${t.rejectKey} is not null`),
    index("household_contracts_linked_loan_idx")
      .on(t.linkedLoanAccountId)
      .where(sql`${t.linkedLoanAccountId} is not null`),
  ],
).enableRLS();

export const budgetTransactions = pgTable(
  "budget_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    accountId: uuid("account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    /** Optional link to account_statements (Statement check batch). */
    statementId: uuid("statement_id").references(() => accountStatements.id, {
      onDelete: "set null",
    }),
    /** Obligation overlay — one booking → at most one contract. */
    contractId: uuid("contract_id").references(() => householdContracts.id, {
      onDelete: "set null",
    }),
    date: date("date").notNull(),
    /** Counterpart title — leftover plaintext or `enc:book:v1:`. */
    payee: text("payee").notNull().default(""),
    /** Original bank counterpart+memo when a rule rewrote `payee` for display. Envelope same as payee. */
    bankPayee: text("bank_payee"),
    amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
    flow: text("flow").notNull().default("expense"),
    category: text("category").notNull(),
    /** Booking note — leftover plaintext or `enc:book:v1:`. */
    notes: text("notes"),
    importHash: text("import_hash"),
    /**
     * Holen / manual slot row: primary import hash of the one bank file line
     * it stands for. Never set on file-import rows. `import_hash` stays.
     */
    linkedImportHash: text("linked_import_hash"),
    importNote: text("import_note"),
    /**
     * cleared + import_hash = hidden twin (reconcile drop or merge tombstone).
     * Keeps its hash so the same bank line never re-imports; counts as a
     * soft/C-1/Holen duplicate only while its reconcile partner is visible on
     * the same account.
     */
    cleared: boolean("cleared").notNull().default(false),
    transferPairId: uuid("transfer_pair_id"),
    /** Legs point at the identity booking. Identity and unsplit: null. */
    splitParentId: uuid("split_parent_id"),
    /** `identity` | `leg` | null (unsplit). */
    splitRole: text("split_role"),
    /** Portemonnaie S3 F5 (identity row): cumulative line count per split step. */
    cashSplitSteps: integer("cash_split_steps").array(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    ...userOwnedPolicies(t.userId),
    uniqueIndex("budget_transactions_import_hash_unique")
      .on(t.userId, t.importHash)
      .where(sql`${t.importHash} is not null`),
    uniqueIndex("budget_transactions_linked_import_hash_unique")
      .on(t.userId, t.linkedImportHash)
      .where(sql`${t.linkedImportHash} is not null`),
    index("budget_transactions_contract_id_idx")
      .on(t.contractId)
      .where(sql`${t.contractId} is not null`),
    foreignKey({
      name: "budget_transactions_split_parent_id_fk",
      columns: [t.splitParentId],
      foreignColumns: [t.id],
    }).onDelete("cascade"),
    index("budget_transactions_split_parent_id_idx")
      .on(t.userId, t.splitParentId)
      .where(sql`${t.splitParentId} is not null`),
    check(
      "budget_transactions_split_role_check",
      sql`(
        (${t.splitRole} is null and ${t.splitParentId} is null)
        or (${t.splitRole} = 'identity' and ${t.splitParentId} is null)
        or (
          ${t.splitRole} = 'leg'
          and ${t.splitParentId} is not null
          and ${t.importHash} is null
        )
      )`,
    ),
  ],
).enableRLS();

export const budgetReceiptMatches = pgTable(
  "budget_receipt_matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    identityId: uuid("identity_id")
      .notNull()
      .references(() => budgetTransactions.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    sourceHash: text("source_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    ...userOwnedPolicies(t.userId),
    uniqueIndex("budget_receipt_matches_identity_hash_unique").on(
      t.userId,
      t.identityId,
      t.sourceHash,
    ),
  ],
).enableRLS();

export const budgetReceiptLines = pgTable(
  "budget_receipt_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => budgetReceiptMatches.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    orderId: text("order_id"),
    orderDate: date("order_date"),
    asin: text("asin"),
    title: text("title").notNull().default(""),
    quantity: numeric("quantity", { precision: 18, scale: 4 })
      .notNull()
      .default("1"),
    amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
    status: text("status"),
    sourceHash: text("source_hash").notNull(),
  },
  (t) => [
    ...userOwnedPolicies(t.userId),
    index("budget_receipt_lines_match_id_idx").on(t.matchId),
  ],
).enableRLS();

export const budgetRules = pgTable(
  "budget_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    payeeContains: text("payee_contains").notNull(),
    amountMin: numeric("amount_min", { precision: 18, scale: 2 }),
    amountMax: numeric("amount_max", { precision: 18, scale: 2 }),
    /** Optional Actuals title when this rule matches. Matching still uses bank text. */
    displayPayee: text("display_payee"),
    /**
     * Manual cash account for an ATM rule filed as Kontotransfer.
     * The Giro row stays Actuals; this account receives one logbook deposit.
     */
    destinationAccountId: uuid("destination_account_id").references(
      () => accounts.id,
      { onDelete: "set null" },
    ),
    /** Darlehensvertrag this Schuldenrückzahlung rule files. */
    linkedContractId: uuid("linked_contract_id").references(
      () => householdContracts.id,
      { onDelete: "set null" },
    ),
    category: text("category").notNull(),
    flow: text("flow").notNull().default("expense"),
    priority: integer("priority").notNull().default(100),
    /**
     * Provenance: user | starter | ai_ask | suggestion | import | merken.
     * Null = legacy row created before source tracking.
     */
    source: text("source"),
    /** Conflict / unique key — written by the app via normalizeRulePattern. */
    normalizedPattern: text("normalized_pattern"),
    /** Later exact twins kept for history; excluded from the unique index (0152 widened key). */
    superseded: boolean("superseded").notNull().default(false),
    lastAppliedAt: timestamp("last_applied_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    ...userOwnedPolicies(t.userId),
    index("budget_rules_linked_contract_idx")
      .on(t.linkedContractId)
      .where(sql`${t.linkedContractId} is not null`),
    // NOTE: SQL migration 0152 adds NULLS NOT DISTINCT on the widened key.
    uniqueIndex("budget_rules_user_flow_pattern_exact_uidx")
      .on(
        t.userId,
        t.flow,
        t.normalizedPattern,
        t.category,
        t.amountMin,
        t.amountMax,
      )
      .where(
        sql`${t.superseded} = false AND ${t.normalizedPattern} is not null AND char_length(${t.normalizedPattern}) > 0`,
      ),
  ],
).enableRLS();

export const budgetEntries = pgTable(
  "budget_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    month: integer("month").notNull(),
    category: text("category").notNull(),
    entryKind: text("entry_kind").notNull().default("variable"),
    flow: text("flow").notNull().default("expense"),
    recurrence: text("recurrence").notNull().default("monthly"),
    planned: numeric("planned", { precision: 18, scale: 2 })
      .notNull()
      .default("0"),
    actual: numeric("actual", { precision: 18, scale: 2 })
      .notNull()
      .default("0"),
    /**
     * Plan note — `enc:book:v1:` (user's book household) or leftover
     * plaintext. System marker notes (`Auto-rollup from transactions` and
     * the others in `budget-entry-notes-shared.ts`) stay plaintext so code
     * and SQL can match them.
     */
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(
      t.userId,
      t.year,
      t.month,
      t.category,
      t.entryKind,
      t.recurrence,
      t.flow,
    ),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();
