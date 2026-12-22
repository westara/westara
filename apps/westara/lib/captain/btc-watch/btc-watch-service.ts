import "server-only";

import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

/**
 * Bitcoin watch-only connect / disconnect (capability).
 * Bitcoin mainnet zpub preferred — never private keys.
 */

import { and, count, eq, inArray, isNotNull, like } from "drizzle-orm";
import { syncAccountConnectionStatusFromLiveSources } from "@/lib/captain/accounts/account-link-extras";
import {
  type BtcWalletChain,
  btcWalletBookSymbol,
  btcWalletChainOrBitcoin,
  btcWalletLedgerPrefix,
} from "@/lib/captain/accounts/btc-wallet-chain-shared";
import { previewReceiveAddresses } from "@/lib/captain/btc-watch/btc-watch-derive-shared";
import { bip32FingerprintFromXpub } from "@/lib/captain/btc-watch/btc-watch-fingerprint-shared";
import {
  parseBtcEsploraBaseUrl,
  platformIndexerDisplayHost,
} from "@/lib/captain/btc-watch/btc-watch-indexer-url-shared";
import { isBtcWatchImportExternalRef } from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import {
  decryptBtcWatchSecret,
  encryptBtcWatchSecret,
  isBtcWatchEncryptedBlob,
  requireBtcWatchEncryptionOrThrow,
} from "@/lib/captain/btc-watch/btc-watch-secrets";
import {
  BTC_WATCH_DEFAULT_GAP_LIMIT,
  BTC_WATCH_MAX_ACCOUNTS_PER_USER_DEFAULT,
  type BtcWatchConnectInput,
  type BtcWatchConnectionPublic,
  type BtcWatchScriptType,
  isBtcWatchScriptType,
} from "@/lib/captain/btc-watch/btc-watch-shared";
import {
  parseBtcExtendedPublicKey,
  resolveBtcWatchScriptType,
} from "@/lib/captain/btc-watch/btc-watch-slip132-shared";
import {
  createEsploraIndexer,
  isCustomIndexerAllowed,
  platformEsploraBaseUrl,
  xbtPlatformEsploraBaseUrl,
} from "@/lib/captain/btc-watch/esplora-client";
import { rebuildHoldingForSymbol } from "@/lib/captain/fleet/holdings-projection";
import { withUserDb } from "@/lib/db";
import {
  accounts,
  btcWatchConnections,
  transactions,
} from "@/lib/db/domain-schema";
import {
  type HouseholdLedgerScope,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import { policyBtcWatchMaxAccountsPerUser } from "@/lib/ops/platform-policy";

function maxAccountsPerUser(): number {
  const n = policyBtcWatchMaxAccountsPerUser();
  return Number.isFinite(n) && n > 0
    ? Math.floor(n)
    : BTC_WATCH_MAX_ACCOUNTS_PER_USER_DEFAULT;
}

function mapPublic(
  row: typeof btcWatchConnections.$inferSelect,
): BtcWatchConnectionPublic {
  return {
    id: row.id,
    accountId: row.accountId,
    fingerprint: row.xpubFingerprint,
    scriptType: row.scriptType as BtcWatchScriptType,
    accountIndex: row.accountIndex,
    gapLimit: row.gapLimit,
    indexerType: row.indexerType === "esplora" ? "esplora" : "platform",
    indexerDisplayHost: row.indexerDisplayHost,
    status:
      row.status === "error"
        ? "error"
        : row.status === "disconnected"
          ? "disconnected"
          : "active",
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    lastError: row.lastError,
    highestReceiveIndex: row.highestReceiveIndex,
    highestChangeIndex: row.highestChangeIndex,
    balanceSats: row.balanceSats.toString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function assertBtcWatchRowWrite(
  scope: HouseholdLedgerScope,
  rowUserId: string,
): void {
  if (
    !canWriteHouseholdLedgerRow({
      actorUserId: scope.actorUserId,
      actorRole: scope.role,
      rowUserId,
      filter: scope.filter,
    })
  ) {
    throw new HouseholdWriteAccessError();
  }
}

export async function resolveBtcWatchConnectionWriteOwner(
  actorUserId: string,
  lookup: { connectionId: string } | { accountId: string },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ userId: string; connectionId: string; accountId: string } | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  const row = await withHouseholdLedgerDb(scope, async (db) => {
    const [found] = await db
      .select({
        id: btcWatchConnections.id,
        userId: btcWatchConnections.userId,
        accountId: btcWatchConnections.accountId,
      })
      .from(btcWatchConnections)
      .where(
        and(
          ledgerUserIdPredicate(
            btcWatchConnections.userId,
            scope.filterUserIds,
          ),
          "connectionId" in lookup
            ? eq(btcWatchConnections.id, lookup.connectionId)
            : eq(btcWatchConnections.accountId, lookup.accountId),
        ),
      )
      .limit(1);
    return found ?? null;
  });
  if (!row) return null;
  assertBtcWatchRowWrite(scope, row.userId);
  return {
    userId: row.userId,
    connectionId: row.id,
    accountId: row.accountId,
  };
}

export async function getBtcWatchConnectionForAccount(
  actorUserId: string,
  accountId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BtcWatchConnectionPublic | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  return withHouseholdLedgerDb(scope, async (db) => {
    const [row] = await db
      .select()
      .from(btcWatchConnections)
      .where(
        and(
          eq(btcWatchConnections.accountId, accountId),
          ledgerUserIdPredicate(
            btcWatchConnections.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    return row ? mapPublic(row) : null;
  });
}

export type BtcWatchPreviewResult = {
  fingerprint: string;
  scriptType: BtcWatchScriptType;
  prefix: string;
  receiveAddresses: string[];
  indexerDisplayHost: string;
};

function platformIndexerForChain(chain: BtcWalletChain): string {
  return chain === "xbt"
    ? xbtPlatformEsploraBaseUrl()
    : platformEsploraBaseUrl();
}

async function watchChainForAccount(
  actorUserId: string,
  accountId: string,
  personFilter: HouseholdPersonFilter,
): Promise<BtcWalletChain> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const network = await withHouseholdLedgerDb(scope, async (db) => {
    if (scope.filterUserIds.length === 0) return null;
    const [row] = await db
      .select({ network: accounts.network })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, accountId),
          ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    return row?.network ?? null;
  });
  return btcWalletChainOrBitcoin(network);
}

export async function previewBtcWatchConnect(
  actorUserId: string,
  input: BtcWatchConnectInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BtcWatchPreviewResult> {
  await ensurePlatformRuntimeSettingsLoaded();

  const parsed = parseBtcExtendedPublicKey(input.extendedPublicKey);
  if (!parsed.ok) throw new Error(parsed.code);
  const script = resolveBtcWatchScriptType(
    parsed,
    input.scriptType && isBtcWatchScriptType(input.scriptType)
      ? input.scriptType
      : null,
  );
  if (!script.ok) throw new Error("SCRIPT_TYPE_REQUIRED");

  const chain = await watchChainForAccount(
    actorUserId,
    input.accountId,
    personFilter,
  );
  let indexerHost = platformIndexerDisplayHost(platformIndexerForChain(chain));
  if (input.customEsploraUrl?.trim()) {
    if (!isCustomIndexerAllowed()) throw new Error("CUSTOM_INDEXER_DISABLED");
    const url = parseBtcEsploraBaseUrl(input.customEsploraUrl, {
      allowHttp: process.env.NODE_ENV === "development",
    });
    if (!url.ok) throw new Error(url.code);
    const indexer = createEsploraIndexer(url.baseUrl);
    await indexer.getTipHeight();
    indexerHost = url.displayHost;
  }

  const fingerprint = bip32FingerprintFromXpub(parsed.normalizedXpub);
  const addrs = previewReceiveAddresses(
    parsed.normalizedXpub,
    script.scriptType,
    3,
  );

  return {
    fingerprint,
    scriptType: script.scriptType,
    prefix: parsed.prefix,
    receiveAddresses: addrs.map((a) => a.address),
    indexerDisplayHost: indexerHost,
  };
}

export async function connectBtcWatch(
  actorUserId: string,
  input: BtcWatchConnectInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BtcWatchConnectionPublic> {
  await ensurePlatformRuntimeSettingsLoaded();

  // Validate the zpub first so garbage keys always surface as 400, even when
  // encryption or household resolution would otherwise fail first (503/500).
  const parsed = parseBtcExtendedPublicKey(input.extendedPublicKey);
  if (!parsed.ok) throw new Error(parsed.code);
  const script = resolveBtcWatchScriptType(
    parsed,
    input.scriptType && isBtcWatchScriptType(input.scriptType)
      ? input.scriptType
      : null,
  );
  if (!script.ok) throw new Error("SCRIPT_TYPE_REQUIRED");

  requireBtcWatchEncryptionOrThrow();
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const acct = await withHouseholdLedgerDb(scope, async (db) => {
    if (scope.filterUserIds.length === 0) return null;
    const [row] = await db
      .select({
        id: accounts.id,
        userId: accounts.userId,
        accountType: accounts.accountType,
        network: accounts.network,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, input.accountId),
          ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    return row ?? null;
  });
  if (!acct) throw new Error("ACCOUNT_NOT_FOUND");
  assertBtcWatchRowWrite(scope, acct.userId);
  const userId = acct.userId;
  const chain = btcWalletChainOrBitcoin(acct.network);
  const bookSymbol = btcWalletBookSymbol(chain);
  const ledgerPrefix = btcWalletLedgerPrefix(chain);

  let indexerType: "platform" | "esplora" = "platform";
  let indexerUrlEncrypted: string | null = null;
  let indexerDisplayHost: string | null = null;

  if (input.customEsploraUrl?.trim()) {
    if (!isCustomIndexerAllowed()) throw new Error("CUSTOM_INDEXER_DISABLED");
    const url = parseBtcEsploraBaseUrl(input.customEsploraUrl, {
      allowHttp: process.env.NODE_ENV === "development",
    });
    if (!url.ok) throw new Error(url.code);
    const indexer = createEsploraIndexer(url.baseUrl);
    await indexer.getTipHeight();
    const probe = previewReceiveAddresses(
      parsed.normalizedXpub,
      script.scriptType,
      1,
    )[0];
    if (probe) {
      await indexer.getAddressUtxos(probe.address);
    }
    indexerType = "esplora";
    indexerUrlEncrypted = encryptBtcWatchSecret(url.baseUrl);
    indexerDisplayHost = url.displayHost;
  }

  const fingerprint = bip32FingerprintFromXpub(parsed.normalizedXpub);
  // Always AES-GCM enc:v1: — never plaintext in DB
  const xpubEncrypted = encryptBtcWatchSecret(parsed.normalizedXpub);
  if (!isBtcWatchEncryptedBlob(xpubEncrypted)) {
    throw new Error("ENCRYPT_FAILED");
  }
  const gapLimit = Math.min(
    Math.max(input.gapLimit ?? BTC_WATCH_DEFAULT_GAP_LIMIT, 5),
    50,
  );
  const accountIndex = Math.max(0, input.accountIndex ?? 0);
  const replaceBtcLedger = input.replaceBtcLedger === true;

  return withHouseholdLedgerDb(scope, async (db) => {
    if (acct.accountType !== "btc_wallet") throw new Error("NOT_BTC_WALLET");

    const [existing] = await db
      .select({
        id: btcWatchConnections.id,
        xpubFingerprint: btcWatchConnections.xpubFingerprint,
        scriptType: btcWatchConnections.scriptType,
        status: btcWatchConnections.status,
      })
      .from(btcWatchConnections)
      .where(
        and(
          eq(btcWatchConnections.accountId, input.accountId),
          eq(btcWatchConnections.userId, userId),
        ),
      )
      .limit(1);

    if (!existing) {
      const [cnt] = await db
        .select({ n: count() })
        .from(btcWatchConnections)
        .where(eq(btcWatchConnections.userId, userId));
      if ((cnt?.n ?? 0) >= maxAccountsPerUser()) {
        throw new Error("MAX_WATCH_ACCOUNTS");
      }
    }

    // Same account-level key can still change script type (bare xpub) → different addresses.
    // Different fingerprint or script type → full rescan from index 0.
    const mustRescan =
      !!existing &&
      (existing.xpubFingerprint !== fingerprint ||
        existing.scriptType !== script.scriptType);

    if (replaceBtcLedger) {
      await db
        .delete(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, input.accountId),
            eq(transactions.symbol, bookSymbol),
          ),
        );
      await rebuildHoldingForSymbol(db, userId, input.accountId, bookSymbol);
    } else if (mustRescan) {
      // Different zpub/script — drop prior watch-only imports so they cannot
      // double-count against the new address set (manual rows kept).
      const candidates = await db
        .select({
          id: transactions.id,
          externalRef: transactions.externalRef,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, input.accountId),
            eq(transactions.symbol, bookSymbol),
            isNotNull(transactions.externalRef),
            like(transactions.externalRef, `${ledgerPrefix}:%`),
          ),
        );
      const ids = candidates
        .filter((r) => isBtcWatchImportExternalRef(r.externalRef))
        .map((r) => r.id);
      if (ids.length > 0) {
        const chunk = 100;
        for (let i = 0; i < ids.length; i += chunk) {
          await db
            .delete(transactions)
            .where(
              and(
                eq(transactions.userId, userId),
                eq(transactions.accountId, input.accountId),
                inArray(transactions.id, ids.slice(i, i + chunk)),
              ),
            );
        }
        await rebuildHoldingForSymbol(db, userId, input.accountId, bookSymbol);
      }
    }

    const now = new Date();
    const values = {
      userId,
      accountId: input.accountId,
      xpubEncrypted,
      xpubFingerprint: fingerprint,
      scriptType: script.scriptType,
      accountIndex,
      gapLimit,
      indexerType,
      // Explicit null clears prior custom indexer when switching to platform
      indexerUrlEncrypted,
      indexerDisplayHost,
      status: "active" as const,
      lastError: null as string | null,
      updatedAt: now,
      // New key / replace ledger: full rescan from index 0.
      // Recovering from error: clear multi-tick cursors so we don't resume a
      // broken mid-pass after a hard failure (keep progress only if still healthy).
      ...(mustRescan || replaceBtcLedger
        ? {
            highestReceiveIndex: -1,
            highestChangeIndex: -1,
            scanReceiveCursor: 0,
            scanChangeCursor: 0,
            balanceScanReceiveCursor: 0,
            balanceScanChangeCursor: 0,
            balanceScanSats: BigInt(0),
            balanceSats: BigInt(0),
            lastSyncedAt: null as Date | null,
          }
        : existing?.status === "error"
          ? {
              scanReceiveCursor: 0,
              scanChangeCursor: 0,
              balanceScanReceiveCursor: 0,
              balanceScanChangeCursor: 0,
              balanceScanSats: BigInt(0),
            }
          : {}),
    };

    if (existing) {
      const [row] = await db
        .update(btcWatchConnections)
        .set(values)
        .where(eq(btcWatchConnections.id, existing.id))
        .returning();
      await db
        .update(accounts)
        .set({ connectionStatus: "connected", updatedAt: now })
        .where(eq(accounts.id, input.accountId));
      if (!row) throw new Error("CONNECT_FAILED");
      return mapPublic(row);
    }

    const [row] = await db
      .insert(btcWatchConnections)
      .values({
        ...values,
        highestReceiveIndex: -1,
        highestChangeIndex: -1,
        scanReceiveCursor: 0,
        scanChangeCursor: 0,
        balanceSats: BigInt(0),
        createdAt: now,
      })
      .returning();
    await db
      .update(accounts)
      .set({ connectionStatus: "connected", updatedAt: now })
      .where(eq(accounts.id, input.accountId));
    if (!row) throw new Error("CONNECT_FAILED");
    return mapPublic(row);
  });
}

export type DisconnectBtcWatchOptions = {
  /**
   * When true, delete Logbook rows for this account whose external_ref is a
   * watch-only import (`btc:` or `xbt:` … `:in|out` or reconcile). Manual rows kept.
   */
  wipeImportedHistory?: boolean;
};

export type DisconnectBtcWatchResult = {
  wipedImports: number;
};

export async function disconnectBtcWatch(
  actorUserId: string,
  accountId: string,
  options?: DisconnectBtcWatchOptions,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<DisconnectBtcWatchResult> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const target = await withHouseholdLedgerDb(scope, async (db) => {
    if (scope.filterUserIds.length === 0) return null;
    const [acct] = await db
      .select({ userId: accounts.userId, network: accounts.network })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, accountId),
          ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    return acct ?? null;
  });
  if (!target) return { wipedImports: 0 };
  assertBtcWatchRowWrite(scope, target.userId);
  const userId = target.userId;
  const chain = btcWalletChainOrBitcoin(target.network);
  const bookSymbol = btcWalletBookSymbol(chain);
  const ledgerPrefix = btcWalletLedgerPrefix(chain);
  let wipedImports = 0;

  await withHouseholdLedgerDb(scope, async (db) => {
    // Delete encrypted secrets first (zpub + custom indexer)
    await db
      .delete(btcWatchConnections)
      .where(
        and(
          eq(btcWatchConnections.userId, userId),
          eq(btcWatchConnections.accountId, accountId),
        ),
      );

    if (options?.wipeImportedHistory) {
      // Only auto-imported on-chain rows — never touch broker external_refs
      const candidates = await db
        .select({
          id: transactions.id,
          externalRef: transactions.externalRef,
          symbol: transactions.symbol,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, accountId),
            eq(transactions.symbol, bookSymbol),
            isNotNull(transactions.externalRef),
            like(transactions.externalRef, `${ledgerPrefix}:%`),
          ),
        );

      const ids = candidates
        .filter((r) => isBtcWatchImportExternalRef(r.externalRef))
        .map((r) => r.id);

      if (ids.length > 0) {
        const chunk = 100;
        for (let i = 0; i < ids.length; i += chunk) {
          const slice = ids.slice(i, i + chunk);
          await db
            .delete(transactions)
            .where(
              and(
                eq(transactions.userId, userId),
                eq(transactions.accountId, accountId),
                inArray(transactions.id, slice),
              ),
            );
        }
        wipedImports = ids.length;
        await rebuildHoldingForSymbol(db, userId, accountId, bookSymbol);
      }
    }

    await syncAccountConnectionStatusFromLiveSources(db, userId, accountId);
  });

  return { wipedImports };
}

/**
 * Decrypt secrets for sync worker only.
 * Refuses plaintext rows; never returns secrets in API/public maps.
 */
export async function loadBtcWatchSecrets(
  userId: string,
  connectionId: string,
): Promise<{
  row: typeof btcWatchConnections.$inferSelect;
  normalizedXpub: string;
  indexerBaseUrl: string;
  chain: BtcWalletChain;
} | null> {
  await ensurePlatformRuntimeSettingsLoaded();

  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select()
      .from(btcWatchConnections)
      .where(
        and(
          eq(btcWatchConnections.id, connectionId),
          eq(btcWatchConnections.userId, userId),
        ),
      )
      .limit(1);
    if (!row) return null;

    const [acct] = await db
      .select({ network: accounts.network })
      .from(accounts)
      .where(and(eq(accounts.id, row.accountId), eq(accounts.userId, userId)))
      .limit(1);
    const chain = btcWalletChainOrBitcoin(acct?.network);

    // Fail closed on legacy/plaintext storage
    if (!isBtcWatchEncryptedBlob(row.xpubEncrypted)) {
      throw new Error("PLAINTEXT_SECRET_REFUSED");
    }
    const normalizedXpub = decryptBtcWatchSecret(row.xpubEncrypted);

    let indexerBaseUrl = platformIndexerForChain(chain);
    if (row.indexerType === "esplora") {
      if (!row.indexerUrlEncrypted) {
        // Misconfigured row: claimed custom Esplora but no ciphertext
        throw new Error("INDEXER_URL_MISSING");
      }
      if (!isBtcWatchEncryptedBlob(row.indexerUrlEncrypted)) {
        throw new Error("PLAINTEXT_SECRET_REFUSED");
      }
      const decrypted = decryptBtcWatchSecret(row.indexerUrlEncrypted);
      // Re-validate SSRF denylist at sync time (rules may tighten post-connect)
      const rechecked = parseBtcEsploraBaseUrl(decrypted, {
        allowHttp: process.env.NODE_ENV === "development",
      });
      if (!rechecked.ok) {
        throw new Error("INDEXER_URL_INVALID");
      }
      indexerBaseUrl = rechecked.baseUrl;
    }
    return { row, normalizedXpub, indexerBaseUrl, chain };
  });
}
