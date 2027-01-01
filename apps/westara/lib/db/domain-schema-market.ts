import {
  bigint,
  boolean,
  char,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { profiles } from "./auth-schema";
import {
  alertTypeEnum,
  assetClassEnum,
  momentumSignalEnum,
} from "./domain-schema-enums";
import { publicReadPolicies, userOwnedPolicies } from "./rls";

export const fxRates = pgTable(
  "fx_rates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromCurrency: char("from_currency", { length: 3 }).notNull(),
    toCurrency: char("to_currency", { length: 3 }).notNull().default("EUR"),
    rate: numeric("rate", { precision: 12, scale: 6 }).notNull(),
    asOfDate: date("as_of_date").notNull(),
    source: text("source"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.fromCurrency, t.toCurrency, t.asOfDate),
    ...publicReadPolicies(),
  ],
).enableRLS();

export const priceCache = pgTable(
  "price_cache",
  {
    symbol: text("symbol").notNull(),
    assetClass: assetClassEnum("asset_class").notNull(),
    price: numeric("price", { precision: 18, scale: 6 }).notNull(),
    currency: char("currency", { length: 3 }).notNull().default("USD"),
    changePct: numeric("change_pct", { precision: 8, scale: 4 }),
    volume: numeric("volume", { precision: 24, scale: 2 }),
    source: text("source").notNull(),
    /** When the listing last traded, per the vendor. Null = not stated. */
    marketTime: timestamp("market_time", { withTimezone: true }),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [unique().on(t.symbol, t.assetClass), ...publicReadPolicies()],
).enableRLS();

/** Global equity fundamentals (P/E, ROIC, …) — owner writes, public read. */
export const fundamentalsCache = pgTable(
  "fundamentals_cache",
  {
    symbol: text("symbol").primaryKey(),
    peTtm: numeric("pe_ttm", { precision: 18, scale: 6 }),
    roic: numeric("roic", { precision: 18, scale: 6 }),
    revenueGrowthYoy: numeric("revenue_growth_yoy", {
      precision: 18,
      scale: 6,
    }),
    netDebtToEbitda: numeric("net_debt_to_ebitda", {
      precision: 18,
      scale: 6,
    }),
    dividendYield: numeric("dividend_yield", { precision: 18, scale: 6 }),
    asOf: date("as_of"),
    source: text("source").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("fundamentals_cache_fetched_at_idx").on(t.fetchedAt),
    ...publicReadPolicies(),
  ],
).enableRLS();

/**
 * Public holding marks. The key is an ISIN, a crypto symbol, or a listing ticker.
 * There is still no captain column.
 * Owner writes, public read.
 */
export const holdingLogoCache = pgTable(
  "holding_logo_cache",
  {
    lookupKey: text("lookup_key").primaryKey(),
    status: text("status").notNull(),
    contentType: text("content_type"),
    bodyBase64: text("body_base64"),
    etag: text("etag"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("holding_logo_cache_fetched_at_idx").on(t.fetchedAt),
    ...publicReadPolicies(),
  ],
).enableRLS();

/** Public merchant logos. Domain only — no payee. Owner writes, public read. */
export const merchantLogoCache = pgTable(
  "merchant_logo_cache",
  {
    domain: text("domain").primaryKey(),
    status: text("status").notNull(),
    contentType: text("content_type"),
    bodyBase64: text("body_base64"),
    /** Null until a dark-theme file is stored. Not a copy of the light file. */
    bodyDarkBase64: text("body_dark_base64"),
    etag: text("etag"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("merchant_logo_cache_fetched_at_idx").on(t.fetchedAt),
    ...publicReadPolicies(),
  ],
).enableRLS();

/**
 * Cleaned company label → domain. The hash is not the payee.
 * Owner writes, public read. A miss stores no domain.
 */
export const merchantLogoNames = pgTable(
  "merchant_logo_names",
  {
    labelHash: text("label_hash").primaryKey(),
    status: text("status").notNull(),
    domain: text("domain"),
    /** Cleaned company token. Null until the next ask. Not a booking line. */
    label: text("label"),
    hitCount: integer("hit_count").notNull().default(0),
    /** open follows Logo.dev. pinned and rejected stick. */
    verdict: text("verdict").notNull().default("open"),
    /**
     * Spending category for this pinned shop. Null until an operator sets it.
     * A picture pin does not fill this.
     */
    category: text("category"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("merchant_logo_names_fetched_at_idx").on(t.fetchedAt),
    ...publicReadPolicies(),
  ],
).enableRLS();

export const priceHistory = pgTable(
  "price_history",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    symbol: text("symbol").notNull(),
    assetClass: assetClassEnum("asset_class").notNull(),
    priceDate: date("price_date").notNull(),
    open: numeric("open", { precision: 18, scale: 6 }),
    high: numeric("high", { precision: 18, scale: 6 }),
    low: numeric("low", { precision: 18, scale: 6 }),
    close: numeric("close", { precision: 18, scale: 6 }).notNull(),
    volume: numeric("volume", { precision: 24, scale: 2 }),
  },
  (t) => [
    unique().on(t.symbol, t.assetClass, t.priceDate),
    ...publicReadPolicies(),
  ],
).enableRLS();

export const momentumSignals = pgTable(
  "momentum_signals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    assetClass: assetClassEnum("asset_class").notNull(),
    rsi14: numeric("rsi_14", { precision: 6, scale: 2 }),
    macd: numeric("macd", { precision: 12, scale: 6 }),
    macdSignal: numeric("macd_signal", { precision: 12, scale: 6 }),
    macdHistogram: numeric("macd_histogram", { precision: 12, scale: 6 }),
    strength52w: numeric("strength_52w", { precision: 6, scale: 2 }),
    compositeScore: numeric("composite_score", {
      precision: 5,
      scale: 2,
    }).notNull(),
    signal: momentumSignalEnum("signal").notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.userId, t.symbol, t.assetClass),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

export const aumSnapshots = pgTable(
  "aum_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    snapshotDate: date("snapshot_date").notNull(),
    totalAum: numeric("total_aum", { precision: 18, scale: 2 }).notNull(),
    totalCost: numeric("total_cost", { precision: 18, scale: 2 }),
    dayChange: numeric("day_change", { precision: 18, scale: 2 }),
    dayChangePct: numeric("day_change_pct", { precision: 8, scale: 4 }),
    btcWeight: numeric("btc_weight", { precision: 8, scale: 4 }),
    breakdown: jsonb("breakdown"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.userId, t.snapshotDate),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

export const alerts = pgTable(
  "alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    symbol: text("symbol"),
    alertType: alertTypeEnum("alert_type").notNull(),
    threshold: numeric("threshold", { precision: 18, scale: 6 }).notNull(),
    isActive: boolean("is_active").notNull().default(true),
    lastTriggeredAt: timestamp("last_triggered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [...userOwnedPolicies(t.userId)],
).enableRLS();

export const watchlist = pgTable(
  "watchlist",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    assetClass: assetClassEnum("asset_class").notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [unique().on(t.userId, t.symbol), ...userOwnedPolicies(t.userId)],
).enableRLS();

/** Last War Room / watchlist deep-scan briefing per user + symbol. */
export const watchlistStockScans = pgTable(
  "watchlist_stock_scans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    result: jsonb("result").notNull(),
    modelId: text("model_id"),
    source: text("source").notNull().default("grok"),
    scannedAt: timestamp("scanned_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.userId, t.symbol),
    index("watchlist_stock_scans_user_scanned_idx").on(t.userId, t.scannedAt),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();
