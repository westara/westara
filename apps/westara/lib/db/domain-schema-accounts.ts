import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { profiles } from "./auth-schema";
import {
  accountAttributionEnum,
  accountTypeEnum,
  assetClassEnum,
  connectionStatusEnum,
  momentumSignalEnum,
  transactionTypeEnum,
} from "./domain-schema-enums";
import { households } from "./domain-schema-household";
import {
  householdGoalPolicies,
  publicReadPolicies,
  userOwnedPolicies,
} from "./rls";

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    householdId: uuid("household_id").references(() => households.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    accountType: accountTypeEnum("account_type")
      .notNull()
      .default("bank_portfolio"),
    ownerLabel: text("owner_label"),
    attribution: accountAttributionEnum("attribution")
      .notNull()
      .default("unassigned"),
    /** Broker / wallet statement currency (DB column: base_currency). */
    nativeCurrency: char("base_currency", { length: 3 })
      .notNull()
      .default("EUR"),
    connectionStatus: connectionStatusEnum("connection_status")
      .notNull()
      .default("manual"),
    externalAccountId: text("external_account_id"),
    /**
     * Full IBAN only: compact plaintext or `enc:book:v1:` ciphertext. Typed IBANs are
     * stored beside ibanLast4, sealed when the household book envelope is configured
     * (households without a key outside production SaaS, and rows without a
     * household, keep plaintext). Last-4-only input never lands here.
     * Prefer masked display via ibanLast4 in UI lists.
     */
    iban: text("iban"),
    /** Last 4 of IBAN for safe list/subtitle display. */
    ibanLast4: text("iban_last4"),
    /** Bank / broker / exchange institution label (type-dependent). */
    institutionName: text("institution_name"),
    /**
     * BTC network (e.g. bitcoin) — only meaningful for btc_wallet.
     * Free-text for forward compatibility (Liquid, etc.).
     */
    network: text("network"),
    /** Short free-text note on the account hub — leftover plaintext or `enc:book:v1:`. */
    notes: text("notes"),
    color: text("color").default("#6366f1"),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    /** Null means guess from type and name. True or false is the captain's choice. */
    savingsAccount: boolean("savings_account"),
    /** Physical cash wallet (Portemonnaie). At most one EUR flag per member. */
    isPortemonnaie: boolean("is_portemonnaie").notNull().default(false),
    /** End-value depot. Statement sheet only. Trade import stays off. */
    statementBook: boolean("statement_book").notNull().default(false),
    /** manual, or auto for a wallet created before the Übersicht offer. */
    cashOrigin: text("cash_origin").notNull().default("manual"),
    /** S4-a: the "first" explainer was dismissed for this wallet. */
    cashExplainerDismissedAt: timestamp("cash_explainer_dismissed_at", {
      withTimezone: true,
    }),
    purchaseAmount: numeric("purchase_amount", { precision: 18, scale: 2 }),
    purchaseDate: date("purchase_date"),
    yourValue: numeric("your_value", { precision: 18, scale: 2 }),
    valueAsOf: date("value_as_of"),
    /** SQL DEFAULT false backfills existing rows. Illiquid insert defaults are write-path I4. */
    includeInTotal: boolean("include_in_total").notNull().default(false),
    linkedLoanAccountId: uuid("linked_loan_account_id"),
    illiquidMeta: jsonb("illiquid_meta"),
    remainingPrincipal: numeric("remaining_principal", {
      precision: 18,
      scale: 2,
    }),
    remainingPrincipalAsOf: date("remaining_principal_as_of"),
    /**
     * Darlehensbetrag: the loan's original principal, typed by the captain.
     * Only on `loan`. Übersicht shows the repaid share against Restschuld.
     */
    originalPrincipal: numeric("original_principal", {
      precision: 18,
      scale: 2,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.userId, t.slug),
    foreignKey({
      name: "accounts_linked_loan_account_id_fkey",
      columns: [t.linkedLoanAccountId],
      foreignColumns: [t.id],
    }).onDelete("set null"),
    uniqueIndex("accounts_one_portemonnaie_per_member_uidx")
      .on(t.userId)
      .where(sql`${t.isPortemonnaie} and upper(${t.nativeCurrency}) = 'EUR'`),
    check(
      "accounts_cash_origin_check",
      sql`${t.cashOrigin} in ('manual', 'auto')`,
    ),
    uniqueIndex("accounts_linked_loan_account_id_uidx")
      .on(t.linkedLoanAccountId)
      .where(sql`${t.linkedLoanAccountId} is not null`),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * Named savings target. Progress is the sum of linked Sparkonto balances.
 * Westara does not move money. One account may feed several goals.
 */
export const savingsGoals = pgTable(
  "savings_goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    householdId: uuid("household_id").references(() => households.id, {
      onDelete: "cascade",
    }),
    name: text("name").notNull(),
    targetAmount: numeric("target_amount", {
      precision: 18,
      scale: 2,
    }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    targetDate: date("target_date"),
    /** holiday, home, reserve, or purchase. Null draws no mark. */
    kind: text("kind"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("savings_goals_household_idx").on(t.householdId),
    index("savings_goals_user_idx").on(t.userId),
    check("savings_goals_target_positive", sql`${t.targetAmount} > 0`),
    check(
      "savings_goals_name_len",
      sql`char_length(btrim(${t.name})) between 1 and 80`,
    ),
    check("savings_goals_currency_len", sql`char_length(${t.currency}) = 3`),
    check(
      "savings_goals_kind",
      sql`${t.kind} is null or ${t.kind} in ('holiday', 'home', 'reserve', 'purchase')`,
    ),
    ...householdGoalPolicies(t.userId, t.householdId),
  ],
).enableRLS();

export const savingsGoalAccounts = pgTable(
  "savings_goal_accounts",
  {
    goalId: uuid("goal_id")
      .notNull()
      .references(() => savingsGoals.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    householdId: uuid("household_id").references(() => households.id, {
      onDelete: "cascade",
    }),
  },
  (t) => [
    primaryKey({ columns: [t.goalId, t.accountId] }),
    index("savings_goal_accounts_account_idx").on(t.accountId),
    ...householdGoalPolicies(t.userId, t.householdId),
  ],
).enableRLS();

export const securities = pgTable(
  "securities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    symbol: text("symbol").notNull(),
    name: text("name"),
    assetClass: assetClassEnum("asset_class").notNull(),
    currency: char("currency", { length: 3 }).notNull().default("USD"),
    exchange: text("exchange"),
    coingeckoId: text("coingecko_id"),
  },
  (t) => [unique().on(t.symbol, t.exchange), ...publicReadPolicies()],
).enableRLS();

export const userInstruments = pgTable(
  "user_instruments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    name: text("name"),
    assetClass: assetClassEnum("asset_class").notNull(),
    pricingTicker: text("pricing_ticker").notNull(),
    isin: text("isin"),
    wkn: text("wkn"),
    coingeckoId: text("coingecko_id"),
    /** market = exchange quote. statement = captain-typed NAV, no day feed. */
    quoteMode: text("quote_mode").notNull().default("market"),
    quoteVerifiedAt: timestamp("quote_verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [unique().on(t.userId, t.symbol), ...userOwnedPolicies(t.userId)],
).enableRLS();

export const holdings = pgTable(
  "holdings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    securityId: uuid("security_id").references(() => securities.id),
    symbol: text("symbol").notNull(),
    name: text("name"),
    assetClass: assetClassEnum("asset_class").notNull(),
    currency: char("currency", { length: 3 }).notNull().default("EUR"),
    quantity: numeric("quantity", { precision: 24, scale: 8 })
      .notNull()
      .default("0"),
    avgCost: numeric("avg_cost", { precision: 18, scale: 6 }),
    costBasis: numeric("cost_basis", { precision: 18, scale: 2 }),
    costBasisBase: numeric("cost_basis_base", { precision: 18, scale: 2 }),
    lastPrice: numeric("last_price", { precision: 18, scale: 6 }),
    lastPriceNative: numeric("last_price_native", { precision: 18, scale: 6 }),
    marketValue: numeric("market_value", { precision: 18, scale: 2 }),
    unrealizedPnl: numeric("unrealized_pnl", { precision: 18, scale: 2 }),
    unrealizedPct: numeric("unrealized_pct", { precision: 8, scale: 4 }),
    weightPct: numeric("weight_pct", { precision: 8, scale: 4 }),
    sector: text("sector"),
    roic: numeric("roic", { precision: 8, scale: 4 }),
    ev: numeric("ev", { precision: 18, scale: 2 }),
    ebitda: numeric("ebitda", { precision: 18, scale: 2 }),
    notes: text("notes"),
    /** Report date for a statement-priced fund. Null on a live listing. */
    statementAsOf: date("statement_as_of"),
    momentumScore: numeric("momentum_score", { precision: 5, scale: 2 }),
    momentumSignal: momentumSignalEnum("momentum_signal"),
    priceUpdatedAt: timestamp("price_updated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.accountId, t.symbol),
    index("holdings_user_symbol_idx").on(t.userId, t.symbol),
    index("holdings_user_id_idx").on(t.userId),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/** Managed strategy the captain only sees on a periodic report. */
export const statementSleeves = pgTable(
  "statement_sleeves",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    externalRef: text("external_ref"),
    riskLabel: text("risk_label"),
    managerLabel: text("manager_label"),
    currency: char("currency", { length: 3 }).notNull().default("EUR"),
    costBasisNative: numeric("cost_basis_native", { precision: 18, scale: 2 }),
    equityPct: numeric("equity_pct", { precision: 5, scale: 2 }),
    bondPct: numeric("bond_pct", { precision: 5, scale: 2 }),
    otherPct: numeric("other_pct", { precision: 5, scale: 2 }),
    notes: text("notes"),
    includeInTotal: boolean("include_in_total").notNull().default(true),
    cadence: text("cadence").notNull().default("monthly"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("statement_sleeves_user_idx").on(t.userId),
    index("statement_sleeves_account_idx").on(t.accountId),
    check(
      "statement_sleeves_cadence_chk",
      sql`${t.cadence} in ('monthly', 'quarterly', 'yearly', 'none')`,
    ),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/** One value per report date. The latest as-of is the live mark. */
export const statementMarks = pgTable(
  "statement_marks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    sleeveId: uuid("sleeve_id")
      .notNull()
      .references(() => statementSleeves.id, { onDelete: "cascade" }),
    valueNative: numeric("value_native", { precision: 18, scale: 2 }).notNull(),
    asOf: date("as_of").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.sleeveId, t.asOf),
    index("statement_marks_user_idx").on(t.userId),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    name: text("name"),
    transactionType: transactionTypeEnum("transaction_type").notNull(),
    quantity: numeric("quantity", { precision: 24, scale: 8 }).notNull(),
    price: numeric("price", { precision: 18, scale: 6 }),
    amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
    fee: numeric("fee", { precision: 18, scale: 2 }).default("0"),
    tax: numeric("tax", { precision: 18, scale: 2 }).default("0"),
    currency: char("currency", { length: 3 }).notNull().default("EUR"),
    fxRate: numeric("fx_rate", { precision: 12, scale: 6 }).default("1"),
    amountEur: numeric("amount_eur", { precision: 18, scale: 2 }).notNull(),
    feeBase: numeric("fee_base", { precision: 18, scale: 2 }),
    taxBase: numeric("tax_base", { precision: 18, scale: 2 }),
    transactionDate: date("transaction_date").notNull(),
    exchange: text("exchange"),
    notes: text("notes"),
    importHash: text("import_hash"),
    /** Broker order / position id when present — first-class reimport match. */
    externalRef: text("external_ref"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    ...userOwnedPolicies(t.userId),
    index("transactions_user_symbol_idx").on(t.userId, t.symbol),
    index("transactions_user_date_idx").on(t.userId, t.transactionDate),
    index("transactions_user_account_date_idx").on(
      t.userId,
      t.accountId,
      t.transactionDate,
    ),
    uniqueIndex("transactions_user_account_import_hash_uidx")
      .on(t.userId, t.accountId, t.importHash)
      .where(sql`${t.importHash} is not null`),
    index("transactions_user_external_ref_idx").on(t.userId, t.externalRef),
    uniqueIndex("transactions_user_account_external_ref_uidx")
      .on(t.userId, t.accountId, t.externalRef)
      .where(sql`${t.externalRef} is not null`),
    // 0175 Portemonnaie S5 (S3-9): one booking per Giro deposit per user.
    uniqueIndex("transactions_user_cash_deposit_ref_uidx")
      .on(t.userId, t.externalRef)
      .where(sql`${t.externalRef} like 'cash-deposit:%'`),
  ],
).enableRLS();

/** @deprecated Import-era closed snapshots — closed report replays logbook sells. */
export const closedPositionsLegacy = pgTable(
  "closed_positions_legacy",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    quantity: numeric("quantity", { precision: 24, scale: 8 }).notNull(),
    openDate: date("open_date"),
    closeDate: date("close_date").notNull(),
    openPrice: numeric("open_price", { precision: 18, scale: 6 }),
    closePrice: numeric("close_price", { precision: 18, scale: 6 }),
    costBasis: numeric("cost_basis", { precision: 18, scale: 2 }),
    proceeds: numeric("proceeds", { precision: 18, scale: 2 }),
    realizedPnl: numeric("realized_pnl", { precision: 18, scale: 2 }),
    realizedPct: numeric("realized_pct", { precision: 8, scale: 4 }),
    holdingDays: integer("holding_days"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [...userOwnedPolicies(t.userId)],
).enableRLS();

/** @deprecated Import-era dividend rows — use `transactions` with type `dividend`. */
export const dividendsLegacy = pgTable(
  "dividends_legacy",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    paymentDate: date("payment_date").notNull(),
    amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
    currency: char("currency", { length: 3 }).notNull().default("EUR"),
    amountEur: numeric("amount_eur", { precision: 18, scale: 2 }).notNull(),
    withholdingTax: numeric("withholding_tax", {
      precision: 18,
      scale: 2,
    }).default("0"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [...userOwnedPolicies(t.userId)],
).enableRLS();
