import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { profiles } from "./auth-schema";
import { accounts, holdings, households } from "./domain-schema";
import { userOwnedPolicies } from "./rls";

/**
 * TradingView alert intake. The raw token is never stored — only its SHA-256
 * and a 4-character hint. Signals belong to the captain who issued the URL,
 * the same way a holding belongs to that captain. household_id is the
 * household at issue time. It does not open another member's book.
 * A webhook never changes a holding, a quantity, or an order.
 */

export const tradingviewWebhookTokens = pgTable(
  "tradingview_webhook_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    householdId: uuid("household_id").references(() => households.id, {
      onDelete: "set null",
    }),
    tokenHash: text("token_hash").notNull(),
    tokenHint: text("token_hint").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    /** Shared fixed window so every server process counts the same token. */
    rateWindowStartedAt: timestamp("rate_window_started_at", {
      withTimezone: true,
    }),
    rateWindowCount: integer("rate_window_count").notNull().default(0),
  },
  (t) => [
    uniqueIndex("tradingview_webhook_tokens_hash_uidx").on(t.tokenHash),
    uniqueIndex("tradingview_webhook_tokens_live_user_uidx")
      .on(t.userId)
      .where(sql`${t.revokedAt} is null`),
    index("tradingview_webhook_tokens_user_idx").on(t.userId),
    check(
      "tradingview_webhook_tokens_hash_check",
      sql`${t.tokenHash} ~ '^[a-f0-9]{64}$'`,
    ),
    check(
      "tradingview_webhook_tokens_hint_check",
      sql`char_length(${t.tokenHint}) = 4`,
    ),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

export const tradingviewSignals = pgTable(
  "tradingview_signals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    householdId: uuid("household_id").references(() => households.id, {
      onDelete: "set null",
    }),
    tokenId: uuid("token_id").references(() => tradingviewWebhookTokens.id, {
      onDelete: "set null",
    }),
    source: text("source").notNull().default("tradingview"),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    contentKind: text("content_kind").notNull(),
    rawPayload: text("raw_payload").notNull(),
    parseError: boolean("parse_error").notNull().default(false),
    suspicious: boolean("suspicious").notNull().default(false),
    symbol: text("symbol"),
    action: text("action"),
    price: numeric("price", { precision: 18, scale: 6 }),
    message: text("message"),
    eventAt: timestamp("event_at", { withTimezone: true }),
    holdingId: uuid("holding_id").references(() => holdings.id, {
      onDelete: "set null",
    }),
    accountId: uuid("account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    purgeAfter: timestamp("purge_after", { withTimezone: true })
      .notNull()
      .default(sql`now() + interval '90 days'`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("tradingview_signals_user_received_idx").on(t.userId, t.receivedAt),
    index("tradingview_signals_user_symbol_idx").on(t.userId, t.symbol),
    index("tradingview_signals_holding_idx")
      .on(t.holdingId)
      .where(sql`${t.holdingId} is not null`),
    index("tradingview_signals_purge_idx").on(t.purgeAfter),
    check("tradingview_signals_source_check", sql`${t.source} = 'tradingview'`),
    check(
      "tradingview_signals_content_kind_check",
      sql`${t.contentKind} in ('json', 'text')`,
    ),
    check(
      "tradingview_signals_raw_len_check",
      sql`char_length(${t.rawPayload}) <= 49152`,
    ),
    check(
      "tradingview_signals_message_len_check",
      sql`${t.message} is null or char_length(${t.message}) <= 2000`,
    ),
    check(
      "tradingview_signals_symbol_len_check",
      sql`${t.symbol} is null or char_length(${t.symbol}) <= 32`,
    ),
    check(
      "tradingview_signals_action_len_check",
      sql`${t.action} is null or char_length(${t.action}) <= 16`,
    ),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();
