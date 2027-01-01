import "server-only";

/**
 * Import persistence — Neon writes for parsed multi-sheet import documents.
 * Parse/preview stay in import-parser.ts (Vitest-friendly, no server-only).
 */

import { and, eq, notInArray, sql } from "drizzle-orm";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import { fxCashWalletAccountIdsForUser } from "@/lib/captain/budget/budget-cash-fx-snapshot";
import { resolveBudgetLineDbIdentity } from "@/lib/captain/budget/budget-categories-shared";
import { loadBudgetEntryNotesSealer } from "@/lib/captain/budget/budget-entry-notes-crypto";
import type {
  ImportPersistResult,
  ImportProgress,
  ImportSheetKey,
  ImportValidationError,
  ParsedDividend,
  ParsedTransaction,
  ParsedWorkbook,
} from "@/lib/captain/core/types";
import {
  accountSymbolHasTradeHistory,
  applyHoldingImportMetadataWithDb,
  type HoldingImportMetadata,
  pruneOpeningBalancesNotInKeys,
  rebuildAllHoldingsWithDb,
  upsertOpeningBalanceTransaction,
} from "@/lib/captain/fleet/holdings-projection";
import {
  type HistoricalFxLookup,
  prefetchHistoricalFxRates,
} from "@/lib/captain/fx/fx-service";
import {
  DEFAULT_PORTFOLIO_BASE,
  isFxRateMissingError,
} from "@/lib/captain/fx/fx-shared";
import { purgeAisDepotSnapshotsReplacedByImport } from "@/lib/captain/import/import-ais-snapshot-purge";
import { importCommitRowDedupKeys } from "@/lib/captain/import/import-dedup-shared";
import {
  remapImportTransactionsForCommit,
  type TransactionInstrumentMapping,
} from "@/lib/captain/import/import-instrument-map-shared";
import {
  backfillMissingIsinsFromKnownWknWithDb,
  upsertImportInstrumentsWithDb,
} from "@/lib/captain/import/import-instruments";
import {
  applyTransactionAccountMapping,
  type ProgressCallback,
} from "@/lib/captain/import/import-parser";
import { isLogbookOnlyImport } from "@/lib/captain/import/import-preview-shared";
import { importSymbolsThatCanOpenHoldings } from "@/lib/captain/import/import-symbol-quota-shared";
import {
  loadImportSymbolRefsFromDb,
  mergeImportSymbolRefs,
} from "@/lib/captain/import/import-symbol-refs";
import {
  assertImportTransactionGroupsMapped,
  resolveImportTransactionAccountId,
  type TransactionAccountMapping,
} from "@/lib/captain/import/import-transaction-accounts-shared";
import { transactionNeedsHistoricalFxLookup } from "@/lib/captain/import/import-transaction-amounts-shared";
import {
  addEconomicMatchRow,
  consumeEconomicMatchKeys,
  createEconomicMatchIndex,
  logbookEconomicMatchKeysForRow,
  logbookExternalRefMatchKey,
  normalizeExternalRef,
} from "@/lib/captain/logbook/logbook-soft-match-shared";
import {
  dividendImportHash,
  purgeDivimportHashesFromSet,
} from "@/lib/captain/reports/dividend-import-hash-shared";
import { normalizeTransactionAmountEur } from "@/lib/captain/reports/transaction-amount-shared";
import { resolveTransactionBaseAmounts } from "@/lib/captain/reports/transaction-fx-shared";
import type { CaptainDb } from "@/lib/db";
import {
  accounts,
  aumSnapshots,
  budgetEntries,
  holdings,
  momentumSignals,
  transactions,
} from "@/lib/db/domain-schema";
import { assertSymbolQuotaForSymbols } from "@/lib/entitlements/symbol-quota";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

function toDecimal(value: number | undefined): string | undefined {
  if (value == null || Number.isNaN(value)) return undefined;
  return String(value);
}

function isPostgresUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: string }).code;
  if (code === "23505") return true;
  const cause = (error as { cause?: unknown }).cause;
  if (cause && typeof cause === "object") {
    return (cause as { code?: string }).code === "23505";
  }
  return false;
}

function toRequiredDecimal(value: number | undefined): string {
  const decimal = toDecimal(value);
  if (decimal === undefined) {
    throw new Error("Missing required numeric value for import");
  }
  return decimal;
}

export type { LogbookTransactionDedupIndex } from "@/lib/captain/import/import-persist-dedup";
export {
  getExistingTransactionImportHashes,
  getLogbookTransactionDedupIndex,
  getManualLogbookSoftMatchKeys,
} from "@/lib/captain/import/import-persist-dedup";

// ─── Persist to Neon (Drizzle) ────────────────────────────────────────────

export type PersistWorkbookImportOptions = {
  selectedSheets?: ImportSheetKey[];
  transactionAccountMapping?: TransactionAccountMapping;
  transactionInstrumentMapping?: TransactionInstrumentMapping;
  householdId?: string | null;
  personFilter?: HouseholdPersonFilter;
};

export async function persistWorkbookImport(
  actorUserId: string,
  parsed: ParsedWorkbook,
  onProgress?: ProgressCallback,
  options?: PersistWorkbookImportOptions,
): Promise<ImportPersistResult> {
  const personFilter = options?.personFilter ?? { kind: "all" };
  const selected = new Set(options?.selectedSheets ?? []);
  const importAll = selected.size === 0;
  await assertSymbolQuotaForSymbols(
    actorUserId,
    importSymbolsThatCanOpenHoldings({
      holdings: parsed.holdings,
      transactions: parsed.transactions,
      importHoldings: importAll || selected.has("holdings"),
      importTransactions: importAll || selected.has("transactions"),
    }),
  );
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const fxLookup = await prefetchHistoricalFxRates(
    workbookFxPairs(parsed),
    DEFAULT_PORTFOLIO_BASE,
  );
  const result = await withHouseholdLedgerWrite(scope, async (db) =>
    persistWorkbookImportWithDb(
      db,
      userId,
      parsed,
      fxLookup,
      onProgress,
      options,
    ),
  );

  const counts = result.counts;
  await recordStaffDomainMutation({
    actorUserId,
    action: "data.import.workbook",
    entityType: "import",
    metadata: {
      accounts: counts.accounts,
      holdings: counts.holdings,
      holdingsRemoved: counts.holdingsRemoved,
      transactions: counts.transactions,
      transactionsSkipped: counts.transactionsSkipped,
      closedPositions: counts.closedPositions,
      dividends: counts.dividends,
      budgetEntries: counts.budgetEntries,
      aumSnapshots: counts.aumSnapshots,
      rowsSkippedUnknownAccount: counts.rowsSkippedUnknownAccount,
      dataUserId: userId,
    },
  });
  return result;
}

function transactionCurrency(tx: ParsedTransaction): string {
  return String(tx.currency ?? DEFAULT_PORTFOLIO_BASE).toUpperCase();
}

function dividendCurrency(d: ParsedDividend): string {
  return String(d.currency ?? DEFAULT_PORTFOLIO_BASE)
    .trim()
    .toUpperCase()
    .slice(0, 3);
}

/**
 * Fee or tax in portfolio base.
 * Base currency is identity. A foreign row with no positive rate is not ×1 —
 * that row is skipped before insert; this returns 0 if one still arrives.
 */
function bookedFeeOrTaxBase(
  explicitBase: number | null | undefined,
  native: number | null | undefined,
  fxRate: number | null | undefined,
  currency: string,
): number {
  if (explicitBase != null && Number.isFinite(explicitBase))
    return explicitBase;
  const amount = native ?? 0;
  if (currency === DEFAULT_PORTFOLIO_BASE) return amount;
  if (fxRate == null || !Number.isFinite(fxRate) || fxRate <= 0) return 0;
  return amount * fxRate;
}

/** Trade-date FX pairs resolved before the ledger transaction opens. */
function workbookFxPairs(
  parsed: ParsedWorkbook,
): Array<{ currency: string; date: string }> {
  const pairs: Array<{ currency: string; date: string }> = [];
  for (const tx of parsed.transactions) {
    if (!transactionNeedsHistoricalFxLookup(tx)) continue;
    pairs.push({ currency: transactionCurrency(tx), date: tx.transactionDate });
  }
  for (const d of parsed.dividends) {
    const currency = dividendCurrency(d);
    if (currency === DEFAULT_PORTFOLIO_BASE) continue;
    pairs.push({ currency, date: d.paymentDate });
  }
  return pairs;
}

function fxMissingWarning(
  tab: string,
  row: number,
  currency: string,
  date: string,
): ImportValidationError {
  return {
    tab,
    row,
    field: "currency",
    message: `No ${currency}→${DEFAULT_PORTFOLIO_BASE} rate for ${date}; row not imported`,
    severity: "warning",
    fix: `Add an FX rate or fill the ${DEFAULT_PORTFOLIO_BASE} amount, then re-import`,
  };
}

async function persistWorkbookImportWithDb(
  db: CaptainDb,
  userId: string,
  parsed: ParsedWorkbook,
  fxLookup: HistoricalFxLookup,
  onProgress?: ProgressCallback,
  options?: PersistWorkbookImportOptions,
): Promise<ImportPersistResult> {
  const selected = new Set(options?.selectedSheets ?? []);
  const importAll = selected.size === 0;
  const imports = (key: ImportSheetKey) => importAll || selected.has(key);
  const blockingErrors = parsed.errors.filter(
    (e) => e.message.includes("missing") || e.message.includes("Invalid"),
  );
  if (blockingErrors.length > 0 && parsed.holdings.length === 0) {
    throw new Error(
      `Import validation failed with ${blockingErrors.length} error(s)`,
    );
  }

  const totalSteps =
    parsed.accounts.length +
    parsed.holdings.length +
    parsed.transactions.length +
    parsed.closedPositions.length +
    parsed.dividends.length +
    parsed.budgetEntries.length +
    parsed.aumSnapshots.length +
    parsed.momentumSignals.length;

  let current = 0;
  const tick = async (
    step: string,
    phase: ImportProgress["phase"] = "importing",
  ) => {
    current += 1;
    await onProgress?.({
      phase,
      step,
      current,
      total: Math.max(totalSteps, 1),
    });
  };

  await onProgress?.({
    phase: "validating",
    step: "accounts",
    current: 0,
    total: totalSteps,
  });

  const accountIdByName = new Map<string, string>();
  const accountNameById = new Map<string, string>();

  const existingAccounts = await db
    .select({ id: accounts.id, name: accounts.name })
    .from(accounts)
    .where(eq(accounts.userId, userId));

  for (const row of existingAccounts) {
    accountIdByName.set(row.name, row.id);
    accountNameById.set(row.id, row.name);
  }

  // Refuse before the first write; workbook account names resolve by name below.
  if (imports("transactions")) {
    const knownByName = new Map(accountIdByName);
    for (const acct of parsed.accounts) knownByName.set(acct.name, acct.slug);
    const ownMapping = Object.fromEntries(
      Object.entries(options?.transactionAccountMapping ?? {}).filter(
        ([, id]) => accountNameById.has(id),
      ),
    );
    assertImportTransactionGroupsMapped(
      parsed.transactions,
      ownMapping,
      knownByName,
    );
  }

  for (const acct of parsed.accounts) {
    const [row] = await db
      .insert(accounts)
      .values({
        userId,
        householdId: options?.householdId ?? null,
        name: acct.name,
        slug: acct.slug,
        accountType: acct.accountType,
        ownerLabel: acct.ownerLabel,
        nativeCurrency: acct.nativeCurrency,
        sortOrder: acct.sortOrder,
      })
      .onConflictDoUpdate({
        target: [accounts.userId, accounts.slug],
        set: {
          name: acct.name,
          accountType: acct.accountType,
          ownerLabel: acct.ownerLabel,
          nativeCurrency: acct.nativeCurrency,
          updatedAt: new Date(),
        },
      })
      .returning({ id: accounts.id });

    accountIdByName.set(acct.name, row.id);
    await tick("account");
  }

  // Load full dedupe index once (hashes + economic slots + external refs).
  const dedupRows = await db
    .select({
      date: transactions.transactionDate,
      accountId: transactions.accountId,
      accountName: accounts.name,
      type: transactions.transactionType,
      qty: transactions.quantity,
      price: transactions.price,
      amount: transactions.amount,
      currency: transactions.currency,
      importHash: transactions.importHash,
      externalRef: transactions.externalRef,
    })
    .from(transactions)
    .innerJoin(accounts, eq(transactions.accountId, accounts.id))
    .where(eq(transactions.userId, userId));

  const existingHashes = new Set<string>();
  const existingHashesByAccount = new Map<string, Set<string>>();
  const remainingEconomic = createEconomicMatchIndex();
  const existingExternalRefs = new Set<string>();
  const rememberAccountHash = (accountId: string, hash: string) => {
    existingHashes.add(hash);
    const perAccount = existingHashesByAccount.get(accountId);
    if (perAccount) perAccount.add(hash);
    else existingHashesByAccount.set(accountId, new Set([hash]));
  };
  for (const row of dedupRows) {
    if (row.importHash) rememberAccountHash(row.accountId, row.importHash);
    const qty = Number(row.qty);
    const amount = Number(row.amount);
    const price = row.price != null ? Number(row.price) : null;
    addEconomicMatchRow(
      remainingEconomic,
      logbookEconomicMatchKeysForRow({
        date: String(row.date),
        accountKey: row.accountName,
        type: row.type,
        qty,
        amount,
        currency: row.currency ?? "EUR",
        price,
      }),
    );
    const extKey = logbookExternalRefMatchKey(row.accountName, row.externalRef);
    if (extKey) existingExternalRefs.add(extKey);
  }

  let transactionsSkipped = 0;
  let rowsSkippedUnknownAccount = 0;
  let rowsSkippedMissingFx = 0;
  const persistWarnings: ImportValidationError[] = [];
  let holdingsRemoved = 0;
  const importedHoldingKeys = new Set<string>();
  const holdingMetadataRows: HoldingImportMetadata[] = [];
  const workbookTradeKeys = new Set<string>();

  const accountMapped =
    options?.transactionAccountMapping && imports("transactions")
      ? applyTransactionAccountMapping(
          parsed.transactions,
          options.transactionAccountMapping,
          accountNameById,
        )
      : parsed.transactions;

  const importSymbolRefs = mergeImportSymbolRefs(
    parsed.holdings.map((holding) => ({
      symbol: holding.symbol,
      name: holding.name,
      accountName: holding.accountName,
      isin: holding.isin,
      wkn: holding.wkn,
    })),
    await loadImportSymbolRefsFromDb(db, userId),
  );

  // Propose from account-mapped (still bank tickers), then auto-remap, then captain map.
  // Enqueue path may already have remapped + mapped; re-applying is idempotent.
  const commitTransactions = remapImportTransactionsForCommit(
    accountMapped,
    importSymbolRefs,
    options?.transactionInstrumentMapping,
  );

  for (const tx of commitTransactions) {
    const accountId = resolveImportTransactionAccountId(
      tx,
      options?.transactionAccountMapping,
      accountIdByName,
    );
    if (!accountId) continue;
    workbookTradeKeys.add(`${accountId}:${tx.symbol}`);
  }

  if (imports("transactions")) {
    await purgeAisDepotSnapshotsReplacedByImport({
      db,
      userId,
      transactions: commitTransactions,
      transactionAccountMapping: options?.transactionAccountMapping,
      accountIdByName,
      existingHashes,
      existingHashesByAccount,
    });
    for (const tx of commitTransactions) {
      const accountId = resolveImportTransactionAccountId(
        tx,
        options?.transactionAccountMapping,
        accountIdByName,
      );
      if (!accountId) {
        rowsSkippedUnknownAccount += 1;
        continue;
      }

      // Prefer fleet account name for economic / external-ref keys (post-mapping).
      const fleetAccountName = accountNameById.get(accountId) ?? tx.accountName;
      const { matchHashes, extKey, econKeys } = importCommitRowDedupKeys(
        tx,
        fleetAccountName,
      );
      const storedExternalRef = normalizeExternalRef(tx.externalRef) ?? null;

      const accountHashes = existingHashesByAccount.get(accountId);
      const hashHit = matchHashes.some((hash) => accountHashes?.has(hash));
      const extHit = extKey != null && existingExternalRefs.has(extKey);
      // Only consume economic slots when hash/ref did not already identify the row.
      const economicHit =
        !hashHit && !extHit
          ? consumeEconomicMatchKeys(remainingEconomic, econKeys)
          : false;

      if (hashHit || extHit || economicHit) {
        transactionsSkipped += 1;
        for (const hash of matchHashes) rememberAccountHash(accountId, hash);
        if (extKey) existingExternalRefs.add(extKey);
        await tick("transaction-skip");
        continue;
      }

      const txCurrency = transactionCurrency(tx);
      let fxRate = tx.fxRate;
      let amountEur = tx.amountEur;
      // Prefer parsed feeBase/taxBase when FX was already locked at parse;
      // if we re-resolve historical FX below, recompute base fee/tax from native.
      let feeBase = tx.feeBase;
      let taxBase = tx.taxBase;
      let fxReResolved = false;
      if (transactionNeedsHistoricalFxLookup(tx)) {
        let resolved: Awaited<ReturnType<typeof resolveTransactionBaseAmounts>>;
        try {
          resolved = await resolveTransactionBaseAmounts({
            currency: txCurrency,
            transactionDate: tx.transactionDate,
            amountNative: Math.abs(tx.amount),
            fee: tx.fee ?? 0,
            tax: tx.tax ?? 0,
            getHistoricalFxRate: fxLookup,
          });
        } catch (err) {
          if (!isFxRateMissingError(err)) throw err;
          rowsSkippedMissingFx += 1;
          persistWarnings.push(
            fxMissingWarning(
              "transactions",
              tx.row,
              txCurrency,
              tx.transactionDate,
            ),
          );
          await tick("transaction-skip");
          continue;
        }
        fxRate = resolved.fxRate;
        amountEur = normalizeTransactionAmountEur(
          tx.transactionType,
          resolved.amountBase,
        );
        feeBase = resolved.feeBase;
        taxBase = resolved.taxBase;
        fxReResolved = true;
      }

      try {
        await db.insert(transactions).values({
          userId,
          accountId,
          symbol: tx.symbol,
          name: tx.name ?? null,
          transactionType: tx.transactionType,
          quantity: toRequiredDecimal(tx.quantity),
          price: toDecimal(tx.price),
          amount: toRequiredDecimal(tx.amount),
          fee: toDecimal(tx.fee ?? 0),
          tax: toDecimal(tx.tax ?? 0),
          currency: txCurrency,
          fxRate: toDecimal(fxRate),
          amountEur: toRequiredDecimal(amountEur),
          feeBase: toDecimal(
            fxReResolved
              ? (feeBase ?? 0)
              : bookedFeeOrTaxBase(feeBase, tx.fee, fxRate, txCurrency),
          ),
          taxBase: toDecimal(
            fxReResolved
              ? (taxBase ?? 0)
              : bookedFeeOrTaxBase(taxBase, tx.tax, fxRate, txCurrency),
          ),
          transactionDate: tx.transactionDate,
          exchange: tx.exchange?.trim() ? tx.exchange : null,
          notes: tx.notes?.trim() ? tx.notes : null,
          importHash: tx.importHash,
          externalRef: storedExternalRef,
        });
      } catch (error) {
        // Race / unique index: treat as duplicate skip (23505).
        if (isPostgresUniqueViolation(error)) {
          transactionsSkipped += 1;
          for (const hash of matchHashes) rememberAccountHash(accountId, hash);
          if (extKey) existingExternalRefs.add(extKey);
          consumeEconomicMatchKeys(remainingEconomic, econKeys);
          await tick("transaction-skip");
          continue;
        }
        throw error;
      }
      for (const hash of matchHashes) rememberAccountHash(accountId, hash);
      if (extKey) existingExternalRefs.add(extKey);
      // Do not bump remainingEconomic for this run — same-file symbol
      // collisions stay importable; next import reloads keys from DB.
      workbookTradeKeys.add(`${accountId}:${tx.symbol}`);
      await tick("transaction");
    }
  }

  const importDate = new Date().toISOString().slice(0, 10);

  if (!imports("holdings")) {
    holdingMetadataRows.length = 0;
  }

  for (const h of parsed.holdings) {
    if (!imports("holdings")) continue;
    const accountId = accountIdByName.get(h.accountName);
    if (!accountId) {
      rowsSkippedUnknownAccount += 1;
      continue;
    }

    const key = `${accountId}:${h.symbol}`;
    importedHoldingKeys.add(key);

    holdingMetadataRows.push({
      accountId,
      symbol: h.symbol,
      name: h.name,
      isin: h.isin,
      wkn: h.wkn,
      assetClass: h.assetClass,
      lastPrice: h.lastPrice,
      sector: h.sector,
      roic: h.roic,
      ev: h.ev,
      ebitda: h.ebitda,
      notes: h.notes,
      momentumScore: h.momentumScore,
      momentumSignal: h.momentumSignal,
      weightPct: h.weightPct,
    });

    const hasWorkbookTrades = workbookTradeKeys.has(key);
    const hasDbTrades =
      !hasWorkbookTrades &&
      (await accountSymbolHasTradeHistory(db, userId, accountId, h.symbol));

    if (!hasWorkbookTrades && !hasDbTrades) {
      await upsertOpeningBalanceTransaction(db, userId, {
        accountId,
        symbol: h.symbol,
        name: h.name,
        quantity: h.quantity,
        avgCost: h.avgCost,
        transactionDate: importDate,
        notes: h.notes,
      });
    }

    await tick("holding");
  }

  if (imports("holdings") && importedHoldingKeys.size > 0) {
    holdingsRemoved = await pruneOpeningBalancesNotInKeys(
      db,
      userId,
      importedHoldingKeys,
    );
  }

  if (imports("holdings") || imports("transactions")) {
    // Instruments + ISIN backfill before rebuild so pricing identity is ready.
    // WKN split merge stays on nightly reconcile and the Holdings repair link.
    if (imports("transactions")) {
      await upsertImportInstrumentsWithDb(db, userId, {
        transactions: commitTransactions.map((tx) => ({
          symbol: tx.symbol,
          name: tx.name,
          exchange: tx.exchange,
          isin: tx.isin,
          wkn: tx.wkn,
          accountName: tx.accountName,
          etoroAssetType: tx.assetType,
        })),
        holdings: holdingMetadataRows.map((row) => ({
          symbol: row.symbol,
          name: row.name,
          assetClass: row.assetClass,
          isin: row.isin,
          wkn: row.wkn,
        })),
      });
    } else {
      await backfillMissingIsinsFromKnownWknWithDb(db, userId);
    }
    await rebuildAllHoldingsWithDb(db, userId);
    if (holdingMetadataRows.length > 0) {
      await applyHoldingImportMetadataWithDb(db, userId, holdingMetadataRows);
    }
  }

  // Closed rounds are derived from logbook sells at read time — no legacy table writes.
  if (imports("closed")) {
    for (const c of parsed.closedPositions) {
      if (!accountIdByName.get(c.accountName)) {
        rowsSkippedUnknownAccount += 1;
        continue;
      }
      await tick("closed");
    }
  }

  if (imports("dividends")) {
    await db
      .delete(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.transactionType, "dividend"),
          sql`${transactions.importHash} like 'divimport:%'`,
        ),
      );
    // Wipe removes prior divimport rows; drop their hashes so reimport reinserts
    // instead of treating every row as a duplicate skip (data-loss bug).
    purgeDivimportHashesFromSet(existingHashes);
  }

  for (const d of parsed.dividends) {
    const accountId = accountIdByName.get(d.accountName);
    if (!accountId) {
      rowsSkippedUnknownAccount += 1;
      continue;
    }

    const currency = dividendCurrency(d);
    const amountNative = Math.abs(
      Number.isFinite(d.amount) ? d.amount : d.amountEur,
    );
    let amountEur = Math.abs(d.amountEur);
    let fxRate = 1;
    let taxBase = d.withholdingTax ?? 0;
    if (currency !== DEFAULT_PORTFOLIO_BASE) {
      try {
        const resolved = await resolveTransactionBaseAmounts({
          currency,
          transactionDate: d.paymentDate,
          amountNative,
          fee: 0,
          tax: d.withholdingTax ?? 0,
          getHistoricalFxRate: fxLookup,
        });
        amountEur = Math.abs(resolved.amountBase);
        fxRate = resolved.fxRate;
        taxBase = resolved.taxBase;
      } catch (err) {
        if (!isFxRateMissingError(err)) throw err;
        persistWarnings.push(
          fxMissingWarning("dividends", d.row, currency, d.paymentDate),
        );
        await tick("dividend-skip");
        continue;
      }
    } else if (!Number.isFinite(amountEur) || amountEur === 0) {
      amountEur = amountNative;
    }

    const importHash = `divimport:${dividendImportHash({
      accountId,
      symbol: d.symbol,
      paymentDate: d.paymentDate,
      amountEur,
    })}`;

    if (existingHashes.has(importHash)) {
      await tick("dividend-skip");
      continue;
    }

    await db.insert(transactions).values({
      userId,
      accountId,
      symbol: d.symbol.trim().toUpperCase(),
      transactionType: "dividend",
      quantity: "0",
      price: null,
      amount: toRequiredDecimal(amountNative),
      currency,
      fxRate: String(fxRate),
      amountEur: toRequiredDecimal(amountEur),
      fee: "0",
      tax: toDecimal(d.withholdingTax ?? 0),
      taxBase: toDecimal(taxBase),
      transactionDate: d.paymentDate,
      notes: d.notes,
      importHash,
    });
    existingHashes.add(importHash);
    await tick("dividend");
  }

  const sealPlanNotes =
    parsed.budgetEntries.length > 0
      ? await loadBudgetEntryNotesSealer(userId)
      : null;
  for (const b of parsed.budgetEntries) {
    const identity = resolveBudgetLineDbIdentity(b.category);
    // Missing note stays undefined so a re-import keeps the stored note.
    const notes =
      b.notes !== undefined && sealPlanNotes ? sealPlanNotes(b.notes) : b.notes;
    await db
      .insert(budgetEntries)
      .values({
        userId,
        year: b.year,
        month: b.month,
        category: identity.category,
        flow: identity.flow,
        entryKind: identity.entryKind,
        recurrence: identity.recurrence,
        planned: toRequiredDecimal(b.planned),
        actual: toRequiredDecimal(b.actual),
        notes,
      })
      .onConflictDoUpdate({
        target: [
          budgetEntries.userId,
          budgetEntries.year,
          budgetEntries.month,
          budgetEntries.category,
          budgetEntries.entryKind,
          budgetEntries.recurrence,
          budgetEntries.flow,
        ],
        set: {
          planned: toRequiredDecimal(b.planned),
          actual: toRequiredDecimal(b.actual),
          notes,
          updatedAt: new Date(),
        },
      });
    await tick("budget");
  }

  for (const a of parsed.aumSnapshots) {
    await db
      .insert(aumSnapshots)
      .values({
        userId,
        snapshotDate: a.snapshotDate,
        totalAum: toRequiredDecimal(a.totalAum),
        dayChange: toDecimal(a.dayChange),
        dayChangePct: toDecimal(a.dayChangePct),
        btcWeight: toDecimal(a.btcWeight),
      })
      .onConflictDoUpdate({
        target: [aumSnapshots.userId, aumSnapshots.snapshotDate],
        set: {
          totalAum: toRequiredDecimal(a.totalAum),
          dayChange: toDecimal(a.dayChange),
          dayChangePct: toDecimal(a.dayChangePct),
          btcWeight: toDecimal(a.btcWeight),
        },
      });
    await tick("aum");
  }

  for (const m of parsed.momentumSignals) {
    await db
      .insert(momentumSignals)
      .values({
        userId,
        symbol: m.symbol,
        assetClass: m.assetClass,
        rsi14: toDecimal(m.rsi14),
        macd: toDecimal(m.macd),
        macdSignal: toDecimal(m.macdSignal),
        macdHistogram: toDecimal(m.macdHistogram),
        strength52w: toDecimal(m.strength52w),
        compositeScore: toRequiredDecimal(m.compositeScore),
        signal: m.signal,
      })
      .onConflictDoUpdate({
        target: [
          momentumSignals.userId,
          momentumSignals.symbol,
          momentumSignals.assetClass,
        ],
        set: {
          rsi14: toDecimal(m.rsi14),
          macd: toDecimal(m.macd),
          macdSignal: toDecimal(m.macdSignal),
          macdHistogram: toDecimal(m.macdHistogram),
          strength52w: toDecimal(m.strength52w),
          compositeScore: toRequiredDecimal(m.compositeScore),
          signal: m.signal,
          computedAt: new Date(),
        },
      });
    await tick("momentum");
  }

  // Portemonnaie S5 (D4): FX Portemonnaie wallets are not counted in the
  // import's AUM line. Flag off: empty set, same query as main.
  const fxWallets = await fxCashWalletAccountIdsForUser(db, userId);
  const [aumRow] = await db
    .select({
      total: sql<string>`coalesce(sum(${holdings.marketValue}), 0)`,
    })
    .from(holdings)
    .where(
      fxWallets.size === 0
        ? eq(holdings.userId, userId)
        : and(
            eq(holdings.userId, userId),
            notInArray(holdings.accountId, [...fxWallets]),
          ),
    );

  await onProgress?.({
    phase: "completed",
    step: "done",
    current: totalSteps,
    total: totalSteps,
  });

  const totalAum = Number(aumRow?.total ?? 0);
  const selectedSheets = [...selected];
  const importLabel = isLogbookOnlyImport(selectedSheets)
    ? "Activity imported"
    : "Fleet data imported";
  const transactionsInserted = Math.max(
    0,
    commitTransactions.length -
      transactionsSkipped -
      rowsSkippedUnknownAccount -
      rowsSkippedMissingFx,
  );
  const messageParts: string[] = [importLabel];
  if (transactionsInserted > 0) {
    messageParts.push(
      `${transactionsInserted} transaction${transactionsInserted === 1 ? "" : "s"} added`,
    );
  } else if (imports("transactions") && commitTransactions.length > 0) {
    messageParts.push("no new transactions added");
  }
  if (holdingsRemoved > 0) {
    messageParts.push(`${holdingsRemoved} positions removed`);
  }
  if (transactionsSkipped > 0) {
    messageParts.push(
      `${transactionsSkipped} duplicate transaction${transactionsSkipped === 1 ? "" : "s"} skipped`,
    );
  }
  if (rowsSkippedUnknownAccount > 0) {
    messageParts.push(
      `${rowsSkippedUnknownAccount} row${rowsSkippedUnknownAccount === 1 ? "" : "s"} skipped (unknown account)`,
    );
  }
  if (persistWarnings.length > 0) {
    messageParts.push(
      `${persistWarnings.length} row${persistWarnings.length === 1 ? "" : "s"} skipped (no FX rate)`,
    );
  }
  if (totalAum > 0) {
    messageParts.push(`AUM ${totalAum.toFixed(2)} EUR`);
  }
  const message = messageParts.join(" — ");

  return {
    counts: {
      accounts: parsed.accounts.length,
      holdings: parsed.holdings.length,
      holdingsRemoved,
      transactions: transactionsInserted,
      transactionsSkipped,
      closedPositions: parsed.closedPositions.length,
      dividends: parsed.dividends.length,
      budgetEntries: parsed.budgetEntries.length,
      aumSnapshots: parsed.aumSnapshots.length,
      momentumSignals: parsed.momentumSignals.length,
      rowsSkippedUnknownAccount,
      rowsSkippedMissingFx: persistWarnings.length,
    },
    totalAum,
    errors:
      persistWarnings.length > 0
        ? [...parsed.errors, ...persistWarnings]
        : parsed.errors,
    message,
  };
}
