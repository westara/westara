import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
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
 * Open Banking AIS connection (licensed AISP; provider id is vendor-neutral).
 * No bank credentials — requisition + provider account IDs only.
 */
export const bankAisConnections = pgTable(
  "bank_ais_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    accountId: uuid("account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    /** Vendor id (finapi, banksapi, …). Legacy rows may still say gocardless. */
    provider: text("provider").notNull().default("finapi"),
    institutionId: text("institution_id").notNull(),
    institutionName: text("institution_name"),
    /** FinAPI / aggregator institution mark. Display-only. */
    institutionLogoUrl: text("institution_logo_url"),
    /** Current Web Form / session id. */
    requisitionId: text("requisition_id").notNull(),
    /** Permanent aggregator connection (finAPI bankConnectionId). */
    vendorConnectionId: text("vendor_connection_id"),
    providerAccountId: text("provider_account_id"),
    ibanMasked: text("iban_masked"),
    /** cash | savings | card | depot — products may share an IBAN. */
    remoteKind: text("remote_kind"),
    /** BanksAPI kategorie (GIROKONTO, KREDITKARTE, …). Null for finAPI. */
    remoteProductCode: text("remote_product_code"),
    /** Bank product name from the aggregator. */
    remoteDisplayName: text("remote_display_name"),
    /**
     * Legal holder from the bank — leftover plaintext or `enc:book:v1:`.
     * Own vs Vollmacht / joint.
     */
    remoteHolderName: text("remote_holder_name"),
    /** pending | linked | expired | error | revoked */
    status: text("status").notNull().default("pending"),
    accessExpiresAt: timestamp("access_expires_at", { withTimezone: true }),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    /** Web Form finished and the vendor cache is fresh. Holen skips backgroundUpdate while this is young. */
    vendorCacheReadyAt: timestamp("vendor_cache_ready_at", {
      withTimezone: true,
    }),
    /** Open finAPI backgroundUpdate task. The next Holen resumes it instead of posting another. */
    vendorUpdateTaskId: text("vendor_update_task_id"),
    lastError: text("last_error"),
    /** Vendor DELETE still outstanding. Null once the login is gone, or while it is live. */
    disconnectScheduledAt: timestamp("disconnect_scheduled_at", {
      withTimezone: true,
    }),
    /** Status before removal — restored only by the legacy undo route. */
    disconnectRestoreStatus: text("disconnect_restore_status"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("bank_ais_connections_user_status_idx").on(t.userId, t.status),
    index("bank_ais_connections_disconnect_due_idx")
      .on(t.disconnectScheduledAt)
      .where(sql`${t.disconnectScheduledAt} is not null`),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * AIS Istwerte / Depotumsätze removed by explicit wipe — 30-day restore.
 * Payload is row JSON (no vendor secrets). Forbidden for Ops radar.
 */
export const aisImportWipeBatches = pgTable(
  "ais_import_wipe_batches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    originConnectionId: uuid("origin_connection_id"),
    vendorConnectionId: text("vendor_connection_id"),
    provider: text("provider").notNull().default("finapi"),
    accountIds: uuid("account_ids").array().notNull().default(sql`'{}'`),
    cashCount: integer("cash_count").notNull().default(0),
    logbookCount: integer("logbook_count").notNull().default(0),
    cashPayload: jsonb("cash_payload").notNull().default([]),
    logbookPayload: jsonb("logbook_payload").notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    restoreUntil: timestamp("restore_until", { withTimezone: true }).notNull(),
    restoredAt: timestamp("restored_at", { withTimezone: true }),
    purgedAt: timestamp("purged_at", { withTimezone: true }),
  },
  (t) => [
    index("ais_import_wipe_batches_user_created_idx").on(t.userId, t.createdAt),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * Account merge undo window — 30-day restore.
 * Payloads are row JSON (no secrets, no IBAN). Forbidden for Ops radar.
 */
export const accountMergeBatches = pgTable(
  "account_merge_batches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    keepAccountId: uuid("keep_account_id").notNull(),
    dropAccountSnapshot: jsonb("drop_account_snapshot").notNull(),
    movedIds: uuid("moved_ids").array().notNull().default(sql`'{}'`),
    droppedRows: jsonb("dropped_rows").notNull().default([]),
    carriedFields: jsonb("carried_fields").notNull().default([]),
    repointedRefs: jsonb("repointed_refs").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    restoreUntil: timestamp("restore_until", { withTimezone: true }).notNull(),
    restoredAt: timestamp("restored_at", { withTimezone: true }),
    purgedAt: timestamp("purged_at", { withTimezone: true }),
  },
  (t) => [
    index("account_merge_batches_user_created_idx").on(t.userId, t.createdAt),
    index("account_merge_batches_restore_due_idx")
      .on(t.restoreUntil)
      .where(sql`${t.purgedAt} is null and ${t.restoredAt} is null`),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * Watch-only zpub for a btc_wallet.
 * The chain lives on accounts.network (`bitcoin` or `xbt`).
 * Extended public key encrypted at rest — never private keys.
 */
export const btcWatchConnections = pgTable(
  "btc_watch_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    /** AES-GCM enc:v1:… normalized bip32 xpub. */
    xpubEncrypted: text("xpub_encrypted").notNull(),
    /** BIP32 fingerprint — 8 lowercase hex. */
    xpubFingerprint: text("xpub_fingerprint").notNull(),
    /** p2wpkh | p2sh-p2wpkh | p2pkh */
    scriptType: text("script_type").notNull().default("p2wpkh"),
    accountIndex: integer("account_index").notNull().default(0),
    gapLimit: integer("gap_limit").notNull().default(20),
    /** platform | esplora (custom URL) */
    indexerType: text("indexer_type").notNull().default("platform"),
    indexerUrlEncrypted: text("indexer_url_encrypted"),
    indexerDisplayHost: text("indexer_display_host"),
    /** active | error | disconnected */
    status: text("status").notNull().default("active"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastError: text("last_error"),
    highestReceiveIndex: integer("highest_receive_index").notNull().default(-1),
    highestChangeIndex: integer("highest_change_index").notNull().default(-1),
    /** Next receive index to history-scan (multi-tick resume). */
    scanReceiveCursor: integer("scan_receive_cursor").notNull().default(0),
    /** Next change index to history-scan (multi-tick resume). */
    scanChangeCursor: integer("scan_change_cursor").notNull().default(0),
    /**
     * Next receive index in an in-progress UTXO pass.
     * Past the receive window means receive is already in `balanceScanSats`.
     */
    balanceScanReceiveCursor: integer("balance_scan_receive_cursor")
      .notNull()
      .default(0),
    /** Next change index in an in-progress UTXO pass. */
    balanceScanChangeCursor: integer("balance_scan_change_cursor")
      .notNull()
      .default(0),
    /** Confirmed sats already counted in this UTXO pass. Not the published balance. */
    balanceScanSats: bigint("balance_scan_sats", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    balanceSats: bigint("balance_sats", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    /** Distributed sync lease expiry (multi-instance). */
    syncLeaseUntil: timestamp("sync_lease_until", { withTimezone: true }),
    /** Opaque lease owner token (sync run id). */
    syncLeaseToken: text("sync_lease_token"),
    /** Last full success (history complete + balance written). */
    lastSuccessSyncedAt: timestamp("last_success_synced_at", {
      withTimezone: true,
    }),
    /** Correlation id of last completed attempt (success or partial). */
    lastSyncRunId: text("last_sync_run_id"),
    lastSyncDurationMs: integer("last_sync_duration_ms"),
    lastSyncImported: integer("last_sync_imported"),
    lastSyncAddresses: integer("last_sync_addresses"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.accountId),
    index("btc_watch_connections_user_status_idx").on(t.userId, t.status),
    index("btc_watch_connections_sync_idx")
      .on(t.status, t.lastSyncedAt)
      .where(sql`${t.status} = 'active'`),
    index("btc_watch_connections_lease_idx")
      .on(t.syncLeaseUntil)
      .where(sql`${t.syncLeaseUntil} is not null`),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * Native eToro Read-key connect on bank_portfolio accounts.
 * Personal keys encrypted at rest — never AIS / Zuweisen.
 */
export const etoroConnectConnections = pgTable(
  "etoro_connect_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    realCid: text("real_cid").notNull(),
    apiKeyEncrypted: text("api_key_encrypted").notNull(),
    userKeyEncrypted: text("user_key_encrypted").notNull(),
    displayUsername: text("display_username"),
    cidLast4: text("cid_last4").notNull(),
    status: text("status").notNull().default("active"),
    historyCursorMinDate: date("history_cursor_min_date"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastError: text("last_error"),
    lastImported: integer("last_imported"),
    lastSkipCfd: integer("last_skip_cfd"),
    lastSkipCopy: integer("last_skip_copy"),
    lastSkipLeverage: integer("last_skip_leverage"),
    lastSkipUnmapped: integer("last_skip_unmapped"),
    openQtyGap: boolean("open_qty_gap").notNull().default(false),
    syncLeaseUntil: timestamp("sync_lease_until", { withTimezone: true }),
    syncLeaseToken: text("sync_lease_token"),
    lastSyncRunId: text("last_sync_run_id"),
    lastSyncDurationMs: integer("last_sync_duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.accountId),
    unique().on(t.userId, t.realCid),
    index("etoro_connect_connections_user_status_idx").on(t.userId, t.status),
    index("etoro_connect_connections_sync_idx")
      .on(t.status, t.lastSyncedAt)
      .where(sql`${t.status} in ('active', 'error')`),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * eToro Cash-account Giro shells — children of a depot Read-key connection.
 * Unique CID stays on etoro_connect_connections.
 */
export const etoroConnectCashAccounts = pgTable(
  "etoro_connect_cash_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => etoroConnectConnections.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    vendorAccountId: text("vendor_account_id").notNull(),
    currency: text("currency").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("etoro_connect_cash_accounts_connection_vendor_uidx").on(
      t.connectionId,
      t.vendorAccountId,
    ),
    uniqueIndex("etoro_connect_cash_accounts_account_uidx").on(t.accountId),
    index("etoro_connect_cash_accounts_user_idx").on(t.userId),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * WealthAPI broker-rail on bank_portfolio accounts.
 * Refresh encrypted at rest — never AIS / FIN_API TPP.
 */
export const wealthapiConnectConnections = pgTable(
  "wealthapi_connect_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    vendorUserId: text("vendor_user_id").notNull(),
    refreshEncrypted: text("refresh_encrypted").notNull(),
    vendorBankConnectionId: text("vendor_bank_connection_id"),
    pendingWebformId: text("pending_webform_id"),
    bankSlug: text("bank_slug").notNull(),
    brandLabel: text("brand_label").notNull(),
    status: text("status").notNull().default("pending"),
    historyCursorMinDate: date("history_cursor_min_date"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastError: text("last_error"),
    lastImported: integer("last_imported"),
    lastSkipUnmapped: integer("last_skip_unmapped"),
    openQtyGap: boolean("open_qty_gap").notNull().default(false),
    syncLeaseUntil: timestamp("sync_lease_until", { withTimezone: true }),
    syncLeaseToken: text("sync_lease_token"),
    lastSyncRunId: text("last_sync_run_id"),
    lastSyncDurationMs: integer("last_sync_duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.accountId),
    uniqueIndex("wealthapi_connect_connections_user_vendor_bank_uidx")
      .on(t.userId, t.vendorBankConnectionId)
      .where(sql`${t.vendorBankConnectionId} is not null`),
    index("wealthapi_connect_connections_user_status_idx").on(
      t.userId,
      t.status,
    ),
    index("wealthapi_connect_connections_sync_idx")
      .on(t.status, t.lastSyncedAt)
      .where(sql`${t.status} in ('active', 'error')`),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * WealthAPI cash Giro shells — children of a depot broker connection.
 */
export const wealthapiConnectCashAccounts = pgTable(
  "wealthapi_connect_cash_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => wealthapiConnectConnections.id, {
        onDelete: "cascade",
      }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    vendorAccountId: text("vendor_account_id").notNull(),
    currency: text("currency").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("wealthapi_connect_cash_accounts_connection_vendor_uidx").on(
      t.connectionId,
      t.vendorAccountId,
    ),
    uniqueIndex("wealthapi_connect_cash_accounts_account_uidx").on(t.accountId),
    index("wealthapi_connect_cash_accounts_user_idx").on(t.userId),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * Native IBKR Flex Web Service on bank_portfolio accounts.
 * Token encrypted at rest — never AIS / MCP.
 */
export const ibkrConnectConnections = pgTable(
  "ibkr_connect_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    ibkrAccountId: text("ibkr_account_id").notNull(),
    tokenEncrypted: text("token_encrypted").notNull(),
    queryId: text("query_id").notNull(),
    accountLast4: text("account_last4").notNull(),
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
    status: text("status").notNull().default("active"),
    historyCursorMinDate: date("history_cursor_min_date"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastError: text("last_error"),
    lastImported: integer("last_imported"),
    lastSkipOptions: integer("last_skip_options"),
    lastSkipFutures: integer("last_skip_futures"),
    lastSkipShorts: integer("last_skip_shorts"),
    lastSkipUnmapped: integer("last_skip_unmapped"),
    openQtyGap: boolean("open_qty_gap").notNull().default(false),
    syncLeaseUntil: timestamp("sync_lease_until", { withTimezone: true }),
    syncLeaseToken: text("sync_lease_token"),
    lastSyncRunId: text("last_sync_run_id"),
    lastSyncDurationMs: integer("last_sync_duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique().on(t.accountId),
    unique().on(t.userId, t.ibkrAccountId),
    index("ibkr_connect_connections_user_status_idx").on(t.userId, t.status),
    index("ibkr_connect_connections_sync_idx")
      .on(t.status, t.lastSyncedAt)
      .where(sql`${t.status} in ('active', 'error')`),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();

/**
 * IBKR Cash Report Giro shells — children of a depot Flex connection.
 */
export const ibkrConnectCashAccounts = pgTable(
  "ibkr_connect_cash_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => ibkrConnectConnections.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    currency: text("currency").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("ibkr_connect_cash_accounts_connection_ccy_uidx").on(
      t.connectionId,
      t.currency,
    ),
    uniqueIndex("ibkr_connect_cash_accounts_account_uidx").on(t.accountId),
    index("ibkr_connect_cash_accounts_user_idx").on(t.userId),
    ...userOwnedPolicies(t.userId),
  ],
).enableRLS();
