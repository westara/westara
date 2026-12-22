import "server-only";

import { and, eq } from "drizzle-orm";

import {
  btcWalletBookSymbol,
  btcWalletLedgerPrefix,
} from "@/lib/captain/accounts/btc-wallet-chain-shared";
import type { BtcChainIndexer } from "@/lib/captain/btc-watch/btc-chain-indexer";
import {
  deriveBtcAddressAt,
  gapScanThrough,
  openBtcAccountHdKey,
} from "@/lib/captain/btc-watch/btc-watch-derive-shared";
import {
  type HistoryChainResult,
  scanHistoryChain,
} from "@/lib/captain/btc-watch/btc-watch-history-scan";
import {
  healBtcWatchGrossLegs,
  importDrafts,
} from "@/lib/captain/btc-watch/btc-watch-import-drafts";
import {
  btcWatchLogInfo,
  btcWatchLogWarn,
} from "@/lib/captain/btc-watch/btc-watch-log";
import {
  BTC_WATCH_RECONCILE_NOTES,
  type BtcChainTx,
  btcWatchLedgerSatsFromEvents,
  buildBtcReconcileExternalRef,
  buildWalletAddressSet,
  dedupeBtcLogbookDrafts,
  mapBtcChainTxToLogbookDrafts,
  sumWalletUtxoSats,
} from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import { historicalBtcRate } from "@/lib/captain/btc-watch/btc-watch-rates";
import type { loadBtcWatchSecrets } from "@/lib/captain/btc-watch/btc-watch-service";
import {
  BTC_WATCH_BALANCE_PARTIAL_MESSAGE,
  BTC_WATCH_DEFAULT_GAP_LIMIT,
  BTC_WATCH_PARTIAL_SYNC_MESSAGE,
  type BtcWatchScriptType,
  satsToBtcQuantity,
} from "@/lib/captain/btc-watch/btc-watch-shared";
import {
  attemptMetricsPatch,
  connectionStillMatchesSecrets,
  esploraPaceMs,
  type SyncAttemptMeta,
  sleep,
  syncDeadlineMs,
} from "@/lib/captain/btc-watch/btc-watch-sync-lease";
import {
  type BtcWatchBalanceScan,
  btcWatchBalanceCheckpoint,
  btcWatchPartialBalanceSats,
  planBtcWatchBalanceScan,
  shouldResumeBalanceOnly,
  shouldResumeChangeOnly,
} from "@/lib/captain/btc-watch/btc-watch-sync-resume-shared";
import {
  btcWatchBalanceFetchFailure,
  esploraTransportLogFields,
} from "@/lib/captain/btc-watch/esplora-balance-busy-shared";
import { createEsploraIndexer } from "@/lib/captain/btc-watch/esplora-client";
import { rebuildHoldingForSymbol } from "@/lib/captain/fleet/holdings-projection";
import { applyCachedPricesInDb } from "@/lib/captain/pricing/price-service";
import { getCaptainProfile } from "@/lib/captain/profile";
import { normalizeTransactionAmountEur } from "@/lib/captain/reports/transaction-amount-shared";
import { withUserDb } from "@/lib/db";
import {
  accounts,
  btcWatchConnections,
  transactions,
} from "@/lib/db/domain-schema";
import { assertSymbolQuotaForSymbols } from "@/lib/entitlements/symbol-quota";

export type BtcWatchSyncResult = {
  connectionId: string;
  accountId: string;
  balanceSats: string;
  imported: number;
  skipped: number;
  addressesScanned: number;
  /** True when history will continue on the next sync tick. */
  partial: boolean;
  /** Correlation id for logs + last_sync_run_id. */
  runId: string;
  durationMs: number;
};

export async function runBtcWatchSyncBody(
  userId: string,
  connectionId: string,
  secrets: NonNullable<Awaited<ReturnType<typeof loadBtcWatchSecrets>>>,
  runId: string,
  startedMs: number,
): Promise<BtcWatchSyncResult> {
  const { row, normalizedXpub, indexerBaseUrl, chain } = secrets;
  const bookSymbol = btcWalletBookSymbol(chain);
  const ledgerPrefix = btcWalletLedgerPrefix(chain);
  const scriptType = row.scriptType as BtcWatchScriptType;
  const gapLimit =
    row.gapLimit > 0 ? row.gapLimit : BTC_WATCH_DEFAULT_GAP_LIMIT;
  const indexer: BtcChainIndexer = createEsploraIndexer(indexerBaseUrl, {
    // Bitcoin mirrors must not answer a BLAKE2b wallet.
    platformFailover: chain === "bitcoin" && row.indexerType !== "esplora",
    xbtFailover: chain === "xbt" && row.indexerType !== "esplora",
    runId,
  });
  const deadlineMs = syncDeadlineMs();

  const txById = new Map<string, BtcChainTx>();
  const startReceive = Math.max(0, row.scanReceiveCursor ?? 0);
  const startChange = Math.max(0, row.scanChangeCursor ?? 0);
  /**
   * Multi-tick resume: after receive finished and change is still mid-pass,
   * cursors are (receive=0, change>0). Must not re-scan all receive addresses
   * or the budget is spent before change ever advances.
   */
  const resumeChangeOnly = shouldResumeChangeOnly(startReceive, startChange);
  /** History done; only UTXO balance pass left (prior tick timed out mid-balance). */
  const resumeBalanceOnly = shouldResumeBalanceOnly({
    scanReceiveCursor: startReceive,
    scanChangeCursor: startChange,
    lastError: row.lastError,
    lastSyncedAt: row.lastSyncedAt,
    balancePartialMessage: BTC_WATCH_BALANCE_PARTIAL_MESSAGE,
  });

  const secretIdentity = {
    fingerprint: row.xpubFingerprint,
    scriptType: row.scriptType,
    accountId: row.accountId,
  };

  let receive: HistoryChainResult;
  let change: HistoryChainResult;

  if (resumeBalanceOnly) {
    receive = {
      highest: row.highestReceiveIndex,
      scanned: 0,
      nextCursor: 0,
      complete: true,
    };
    change = {
      highest: row.highestChangeIndex,
      scanned: 0,
      nextCursor: 0,
      complete: true,
    };
  } else if (resumeChangeOnly) {
    receive = {
      highest: row.highestReceiveIndex,
      scanned: 0,
      nextCursor: 0,
      complete: true,
    };
    change = await scanHistoryChain({
      indexer,
      normalizedXpub,
      scriptType,
      chain: 1,
      gapLimit,
      initialHighest: row.highestChangeIndex,
      startIndex: startChange,
      txById,
      deadlineMs,
    });
  } else {
    receive = await scanHistoryChain({
      indexer,
      normalizedXpub,
      scriptType,
      chain: 0,
      gapLimit,
      initialHighest: row.highestReceiveIndex,
      startIndex: startReceive,
      txById,
      deadlineMs,
    });
    change = {
      highest: row.highestChangeIndex,
      scanned: 0,
      nextCursor: startChange,
      complete: false,
    };
    if (receive.complete) {
      change = await scanHistoryChain({
        indexer,
        normalizedXpub,
        scriptType,
        chain: 1,
        gapLimit,
        initialHighest: row.highestChangeIndex,
        startIndex: startChange,
        txById,
        deadlineMs,
      });
    }
  }

  const accountKey = openBtcAccountHdKey(normalizedXpub);
  const highestR = receive.highest;
  const highestC = change.highest;
  const maxR = gapScanThrough(highestR, gapLimit);
  const maxC = gapScanThrough(highestC, gapLimit);
  const derivedAddrs: string[] = [];
  for (let i = 0; i <= maxR; i++) {
    derivedAddrs.push(
      deriveBtcAddressAt(normalizedXpub, scriptType, 0, i, accountKey).address,
    );
  }
  for (let i = 0; i <= maxC; i++) {
    derivedAddrs.push(
      deriveBtcAddressAt(normalizedXpub, scriptType, 1, i, accountKey).address,
    );
  }
  const walletAddresses = buildWalletAddressSet(derivedAddrs);

  const drafts = resumeBalanceOnly
    ? []
    : dedupeBtcLogbookDrafts(
        [...txById.values()].flatMap((tx) =>
          mapBtcChainTxToLogbookDrafts(tx, walletAddresses, { chain }),
        ),
      );

  const profile = await getCaptainProfile(userId);
  const base = profile.baseCurrency.trim().toUpperCase() || "EUR";
  const addressesScanned = receive.scanned + change.scanned;

  const healed = await healBtcWatchGrossLegs({
    userId,
    accountId: row.accountId,
    base,
    chain,
  });
  const { imported: histImportedRaw, skipped: histSkipped } =
    drafts.length === 0
      ? { imported: 0, skipped: 0 }
      : await importDrafts({
          userId,
          accountId: row.accountId,
          base,
          chain,
          drafts,
        });
  const histImported = histImportedRaw + healed;

  const historyComplete = receive.complete && change.complete;

  if (!historyComplete) {
    if (
      !(await connectionStillMatchesSecrets(
        userId,
        connectionId,
        secretIdentity,
      ))
    ) {
      btcWatchLogWarn("stale_connection_abort", {
        runId,
        connectionId,
        phase: "history_partial",
      });
      throw new Error("STALE_CONNECTION");
    }
    const now = new Date();
    // If budget hit before any progress (cursor still 0), leave cursor at 0 so
    // the next tick retries history — never use balance-partial message here.
    const nextReceiveCursor = receive.complete ? 0 : receive.nextCursor;
    const nextChangeCursor = receive.complete
      ? change.complete
        ? 0
        : change.nextCursor
      : startChange;
    const attempt: SyncAttemptMeta = {
      runId,
      startedMs,
      imported: histImported,
      addressesScanned,
    };
    await withUserDb(userId, async (db) => {
      await db
        .update(btcWatchConnections)
        .set({
          highestReceiveIndex: highestR,
          highestChangeIndex: highestC,
          scanReceiveCursor: nextReceiveCursor,
          scanChangeCursor: nextChangeCursor,
          balanceScanReceiveCursor: 0,
          balanceScanChangeCursor: 0,
          balanceScanSats: BigInt(0),
          lastSyncedAt: now,
          lastError: BTC_WATCH_PARTIAL_SYNC_MESSAGE,
          status: "active",
          updatedAt: now,
          ...attemptMetricsPatch(attempt, true),
        })
        .where(eq(btcWatchConnections.id, connectionId));
      await db
        .update(accounts)
        .set({ connectionStatus: "connected", updatedAt: now })
        .where(eq(accounts.id, row.accountId));
    });

    return {
      connectionId,
      accountId: row.accountId,
      balanceSats: btcWatchPartialBalanceSats(row.balanceSats),
      imported: histImported,
      skipped: histSkipped,
      addressesScanned,
      partial: true,
      runId,
      durationMs: Math.max(0, Date.now() - startedMs),
    };
  }

  // Full history pass done — UTXO balance SoT (lighter than re-fetching history).
  // A prior tick may already have summed a prefix. Continue at the failed address.
  const balanceScan = planBtcWatchBalanceScan({
    resumeBalance: resumeBalanceOnly,
    receiveCursor: row.balanceScanReceiveCursor,
    changeCursor: row.balanceScanChangeCursor,
    partialSats: row.balanceScanSats,
    lastSyncedAt: row.lastSyncedAt,
    nowMs: startedMs,
  });
  let confirmedSats = balanceScan.sats;
  if (balanceScan.receiveIndex > 0 || balanceScan.changeIndex > 0) {
    btcWatchLogInfo("balance_resume", {
      runId,
      connectionId,
      receiveIndex: balanceScan.receiveIndex,
      changeIndex: balanceScan.changeIndex,
    });
  }

  function balanceCheckpoint(chain: 0 | 1, index: number): BtcWatchBalanceScan {
    return btcWatchBalanceCheckpoint({
      chain,
      index,
      confirmedSats,
      receiveThrough: maxR,
    });
  }

  async function markBalancePartialAndReturn(
    checkpoint: BtcWatchBalanceScan,
  ): Promise<BtcWatchSyncResult> {
    if (
      !(await connectionStillMatchesSecrets(
        userId,
        connectionId,
        secretIdentity,
      ))
    ) {
      btcWatchLogWarn("stale_connection_abort", {
        runId,
        connectionId,
        phase: "balance_partial",
      });
      throw new Error("STALE_CONNECTION");
    }
    const now = new Date();
    const attempt: SyncAttemptMeta = {
      runId,
      startedMs,
      imported: histImported,
      addressesScanned,
    };
    await withUserDb(userId, async (db) => {
      await db
        .update(btcWatchConnections)
        .set({
          highestReceiveIndex: highestR,
          highestChangeIndex: highestC,
          scanReceiveCursor: 0,
          scanChangeCursor: 0,
          balanceScanReceiveCursor: checkpoint.receiveIndex,
          balanceScanChangeCursor: checkpoint.changeIndex,
          balanceScanSats: checkpoint.sats,
          lastSyncedAt: now,
          // Distinct from history partial — enables balance-only resume
          lastError: BTC_WATCH_BALANCE_PARTIAL_MESSAGE,
          status: "active",
          updatedAt: now,
          ...attemptMetricsPatch(attempt, true),
        })
        .where(eq(btcWatchConnections.id, connectionId));
      await db
        .update(accounts)
        .set({ connectionStatus: "connected", updatedAt: now })
        .where(eq(accounts.id, row.accountId));
    });
    return {
      connectionId,
      accountId: row.accountId,
      balanceSats: btcWatchPartialBalanceSats(row.balanceSats),
      imported: histImported,
      skipped: histSkipped,
      addressesScanned,
      partial: true,
      runId,
      durationMs: Math.max(0, Date.now() - startedMs),
    };
  }

  for (let i = balanceScan.receiveIndex; i <= maxR; i++) {
    if (Date.now() > deadlineMs) {
      return markBalancePartialAndReturn(balanceCheckpoint(0, i));
    }
    const addr = deriveBtcAddressAt(
      normalizedXpub,
      scriptType,
      0,
      i,
      accountKey,
    ).address;
    try {
      const utxos = await indexer.getAddressUtxos(addr);
      confirmedSats += sumWalletUtxoSats(utxos, { confirmedOnly: true });
    } catch (err) {
      btcWatchLogWarn("utxo_fetch_failed", {
        runId,
        connectionId,
        chain: 0,
        index: i,
        ...esploraTransportLogFields(err),
      });
      // Busy, past the budget, or a Bitcoin BTC hard body: keep the last balance
      // and resume this address next tick. Bitcoin XBT still fails the sync.
      if (
        btcWatchBalanceFetchFailure(err, Date.now(), deadlineMs, chain) ===
        "partial"
      ) {
        return markBalancePartialAndReturn(balanceCheckpoint(0, i));
      }
      throw new Error("INDEXER_UNRELIABLE");
    }
    await sleep(esploraPaceMs("balance"));
  }
  for (let i = balanceScan.changeIndex; i <= maxC; i++) {
    if (Date.now() > deadlineMs) {
      return markBalancePartialAndReturn(balanceCheckpoint(1, i));
    }
    const addr = deriveBtcAddressAt(
      normalizedXpub,
      scriptType,
      1,
      i,
      accountKey,
    ).address;
    try {
      const utxos = await indexer.getAddressUtxos(addr);
      confirmedSats += sumWalletUtxoSats(utxos, { confirmedOnly: true });
    } catch (err) {
      btcWatchLogWarn("utxo_fetch_failed", {
        runId,
        connectionId,
        chain: 1,
        index: i,
        ...esploraTransportLogFields(err),
      });
      if (
        btcWatchBalanceFetchFailure(err, Date.now(), deadlineMs, chain) ===
        "partial"
      ) {
        return markBalancePartialAndReturn(balanceCheckpoint(1, i));
      }
      throw new Error("INDEXER_UNRELIABLE");
    }
    await sleep(esploraPaceMs("balance"));
  }

  const balanceSats = confirmedSats;
  let imported = histImported;
  const skipped = histSkipped;

  if (
    !(await connectionStillMatchesSecrets(userId, connectionId, secretIdentity))
  ) {
    btcWatchLogWarn("stale_connection_abort", {
      runId,
      connectionId,
      phase: "balance_complete",
    });
    throw new Error("STALE_CONNECTION");
  }

  await withUserDb(userId, async (db) => {
    const reconcileRef = buildBtcReconcileExternalRef(
      row.accountId,
      ledgerPrefix,
    );
    await db
      .delete(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, row.accountId),
          eq(transactions.externalRef, reconcileRef),
        ),
      );

    const ledgerRows = await db
      .select({
        transactionType: transactions.transactionType,
        quantity: transactions.quantity,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, row.accountId),
          eq(transactions.symbol, bookSymbol),
        ),
      );

    const ledgerSats = btcWatchLedgerSatsFromEvents(
      ledgerRows.map((lr) => ({
        transactionType: String(lr.transactionType),
        quantity: lr.quantity,
      })),
    );
    const deltaSats = balanceSats - ledgerSats;

    if (deltaSats !== BigInt(0)) {
      const absSats = deltaSats < BigInt(0) ? -deltaSats : deltaSats;
      const txType = deltaSats > BigInt(0) ? "transfer_in" : "transfer_out";
      if (txType === "transfer_in") {
        await assertSymbolQuotaForSymbols(userId, [bookSymbol]);
      }
      const today = new Date().toISOString().slice(0, 10);
      const btcEur = await historicalBtcRate(base, today, chain);
      const absQty = Number(satsToBtcQuantity(absSats));
      const priced = btcEur > 0 && absQty > 0;
      const fiatAbs = priced ? absQty * btcEur : 0;
      const amountEur = normalizeTransactionAmountEur(txType, fiatAbs);
      await db.insert(transactions).values({
        userId,
        accountId: row.accountId,
        symbol: bookSymbol,
        name: null,
        transactionType: txType,
        quantity: satsToBtcQuantity(absSats),
        price: priced ? String(fiatAbs / absQty) : null,
        amount: String(Math.abs(amountEur)),
        amountEur: String(amountEur),
        fee: "0",
        tax: "0",
        currency: base,
        fxRate: "1",
        feeBase: "0",
        taxBase: "0",
        transactionDate: today,
        exchange: null,
        notes: BTC_WATCH_RECONCILE_NOTES,
        externalRef: reconcileRef,
      });
      imported++;
    }

    const now = new Date();
    const attempt: SyncAttemptMeta = {
      runId,
      startedMs,
      imported,
      addressesScanned,
    };
    await db
      .update(btcWatchConnections)
      .set({
        balanceSats,
        highestReceiveIndex: highestR,
        highestChangeIndex: highestC,
        scanReceiveCursor: 0,
        scanChangeCursor: 0,
        balanceScanReceiveCursor: 0,
        balanceScanChangeCursor: 0,
        balanceScanSats: BigInt(0),
        lastSyncedAt: now,
        lastError: null,
        status: "active",
        updatedAt: now,
        ...attemptMetricsPatch(attempt, false),
      })
      .where(eq(btcWatchConnections.id, connectionId));

    await db
      .update(accounts)
      .set({ connectionStatus: "connected", updatedAt: now })
      .where(eq(accounts.id, row.accountId));

    await rebuildHoldingForSymbol(db, userId, row.accountId, bookSymbol);
    if (chain === "xbt") await applyCachedPricesInDb(db, userId);
  });

  return {
    connectionId,
    accountId: row.accountId,
    balanceSats: balanceSats.toString(),
    imported,
    skipped,
    addressesScanned,
    partial: false,
    runId,
    durationMs: Math.max(0, Date.now() - startedMs),
  };
}
