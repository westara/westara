/**
 * Multi-sheet import parser (JSON document, logbook-first).
 * Logbook dedup SHA256(date|account|symbol|type|qty|price) · fleet rebuilds from transactions
 */

import type {
  ImportPreview,
  ImportProgress,
  ImportSheetInfo,
  ImportSheetKey,
  ImportValidationError,
  ParsedTransaction,
  ParsedWorkbook,
} from "@/lib/captain/core/types";
import {
  countTransactionDuplicates,
  type EconomicMatchIndex,
  type EconomicMatchIndexSnapshot,
} from "@/lib/captain/import/import-dedup-shared";
import {
  COL,
  findSheet,
  pick,
  sheetToRows,
  str,
  TAB_ALIASES,
} from "@/lib/captain/import/import-parser-columns";
import { buildImportHashFields } from "@/lib/captain/import/import-parser-shared";
import {
  parseAumSheet,
  parseBudgetSheet,
  parseMomentumSheet,
} from "@/lib/captain/import/import-parser-sheets-budget";
import {
  mergeAccounts,
  parseAccountsSheet,
  parseClosedSheet,
  parseDividendsSheet,
  parseHoldingsSheet,
  parseTransactionsSheet,
} from "@/lib/captain/import/import-parser-sheets-portfolio";
import {
  buildSheetMap,
  enrichImportIssues,
  resolveSheetKeyFromTab,
  resolveSheetKeyFromWarning,
  summarizeImportPreview,
} from "@/lib/captain/import/import-preview-shared";
import {
  buildRowManifest,
  countsFromManifest,
  summarizeRowManifest,
} from "@/lib/captain/import/import-row-audit-shared";
import {
  collectTransactionAccountKeys,
  countTransactionsByAccountKey,
  type TransactionAccountMapping,
  transactionAccountKey,
} from "@/lib/captain/import/import-transaction-accounts-shared";
import {
  decodeWestaraImportDocument,
  IMPORT_FORMAT_HINT_MESSAGE,
} from "@/lib/captain/import/westara-import-document-shared";
import {
  collapseStockSplitPairsInTransactions,
  parseStockSplitNotes,
} from "@/lib/captain/ledger/stock-split-shared";

// ─── Sheet aliases (workbook tabs + common variants) ──────────────────────

export type ProgressCallback = (
  progress: ImportProgress,
) => void | Promise<void>;

export { parseNumber } from "@/lib/captain/import/import-parse-shared";
/** Re-export pure helpers for existing import paths. */
export {
  buildImportHashFields,
  mapTransactionType,
  parseExcelDate,
  slugify,
  transactionImportHash,
} from "@/lib/captain/import/import-parser-shared";

function finalizeStockSplitTransactions(
  transactions: ParsedTransaction[],
): ParsedTransaction[] {
  const { transactions: collapsed } =
    collapseStockSplitPairsInTransactions(transactions);

  return collapsed.map((tx) => {
    if (tx.transactionType !== "stock_split") return tx;
    const ratio = parseStockSplitNotes(tx.notes);
    return {
      ...tx,
      ...buildImportHashFields({
        date: tx.transactionDate,
        account: tx.accountName,
        symbol: tx.symbol,
        type: "stock_split",
        qty: ratio?.toQty ?? tx.quantity,
        price: ratio?.fromQty,
        externalRef: tx.externalRef,
      }),
    };
  });
}

export function parseWorkbook(buffer: ArrayBuffer): ParsedWorkbook {
  const doc = decodeWestaraImportDocument(buffer);
  if (!doc) {
    throw new Error(IMPORT_FORMAT_HINT_MESSAGE);
  }

  const sheets = doc.sheets;
  const sheetNames = Object.keys(sheets);
  const warnings: string[] = [];
  const errors: ImportValidationError[] = [];

  const accountsSheet = findSheet(sheetNames, TAB_ALIASES.accounts);
  const holdingsSheet = findSheet(sheetNames, TAB_ALIASES.holdings);
  const txSheet = findSheet(sheetNames, TAB_ALIASES.transactions);
  const closedSheet = findSheet(sheetNames, TAB_ALIASES.closed);
  const dividendsSheet = findSheet(sheetNames, TAB_ALIASES.dividends);
  const budgetSheet = findSheet(sheetNames, TAB_ALIASES.budget);
  const aumSheet = findSheet(sheetNames, TAB_ALIASES.aum);
  const momentumSheet = findSheet(sheetNames, TAB_ALIASES.momentum);

  if (!holdingsSheet) warnings.push("Holdings tab not found");
  if (!txSheet) warnings.push("Transactions tab not found");

  const parsedAccounts = parseAccountsSheet(
    sheetToRows(sheets, accountsSheet),
    errors,
    accountsSheet ?? "Accounts",
  );

  const accountNamesFromRows = new Set<string>();
  const holdingRows = sheetToRows(sheets, holdingsSheet);
  const txRows = sheetToRows(sheets, txSheet);
  const closedRows = sheetToRows(sheets, closedSheet);
  const dividendRows = sheetToRows(sheets, dividendsSheet);

  for (const rows of [holdingRows, txRows, closedRows, dividendRows]) {
    for (const row of rows) {
      const acct = str(pick(row, COL.account));
      if (acct) accountNamesFromRows.add(acct);
    }
  }

  const accountsMerged = mergeAccounts(parsedAccounts, [
    ...accountNamesFromRows,
  ]);

  const holdings = parseHoldingsSheet(
    holdingRows,
    errors,
    holdingsSheet ?? "Holdings",
  );
  const transactionsParsed = finalizeStockSplitTransactions(
    parseTransactionsSheet(
      txRows,
      errors,
      warnings,
      txSheet ?? "Transactions",
      accountsMerged.map((a) => a.name),
      holdings,
    ),
  );
  const closedPositions = parseClosedSheet(
    closedRows,
    errors,
    closedSheet ?? "Closed",
  );
  const dividendsParsed = parseDividendsSheet(
    dividendRows,
    errors,
    dividendsSheet ?? "Dividends",
  );
  const budgetEntries = parseBudgetSheet(
    sheetToRows(sheets, budgetSheet),
    errors,
    budgetSheet ?? "Budget",
  );
  const aumSnapshots = parseAumSheet(
    sheetToRows(sheets, aumSheet),
    errors,
    aumSheet ?? "AUM",
  );
  const momentumSignals = parseMomentumSheet(
    sheetToRows(sheets, momentumSheet),
    errors,
    momentumSheet ?? "Momentum",
  );

  return {
    sheetNames,
    accounts: accountsMerged,
    holdings,
    transactions: transactionsParsed,
    closedPositions,
    dividends: dividendsParsed,
    budgetEntries,
    aumSnapshots,
    momentumSignals,
    warnings,
    errors,
    sourceAccount: doc.source,
  };
}

export type ToImportPreviewOptions = {
  existingTransactionHashes?: ReadonlySet<string>;
  /** Multiset of economic keys for all logbook rows (no symbol). */
  existingEconomicKeyCounts?: ReadonlyMap<string, number>;
  /** Slot-based economic index (preferred over flat key counts). */
  existingEconomicMatchIndex?: EconomicMatchIndex | EconomicMatchIndexSnapshot;
  /** `account|externalRef` keys already in the logbook. */
  existingExternalRefs?: ReadonlySet<string>;
  /** @deprecated Unused for hard skip. Persist and preview are per depot. */
  existingExternalRefsBare?: ReadonlySet<string>;
  /** @deprecated Soft-only symbol keys — warn, do not auto-skip. */
  manualSoftMatchKeys?: ReadonlySet<string>;
  /**
   * Fleet portfolio names to try when workbook account is unmapped
   * (e.g. multi-depot Volksbank → VR Port NB / MB).
   */
  accountAliases?: readonly string[];
};

export function toImportPreview(
  parsed: ParsedWorkbook,
  fileName?: string,
  options?: ToImportPreviewOptions,
): ImportPreview {
  const latestAum = parsed.aumSnapshots.at(-1)?.totalAum;
  const holdingsAum = parsed.holdings.reduce(
    (sum, h) => sum + (h.marketValue ?? 0),
    0,
  );

  const counts = {
    accounts: parsed.accounts.length,
    holdings: parsed.holdings.length,
    transactions: parsed.transactions.length,
    closedPositions: parsed.closedPositions.length,
    dividends: parsed.dividends.length,
    budgetEntries: parsed.budgetEntries.length,
    aumSnapshots: parsed.aumSnapshots.length,
    momentumSignals: parsed.momentumSignals.length,
  };

  const errors = enrichImportIssues(parsed.errors);
  const warnings = [...parsed.warnings];
  const summary = summarizeImportPreview(
    {
      holdings: counts.holdings,
      warnings,
      errors,
    },
    { requireHoldings: false },
  );

  const dedupIndex = {
    existingEconomicKeyCounts: options?.existingEconomicKeyCounts,
    existingEconomicMatchIndex: options?.existingEconomicMatchIndex,
    existingExternalRefs: options?.existingExternalRefs,
    existingExternalRefsBare: options?.existingExternalRefsBare,
    manualSoftMatchKeys: options?.manualSoftMatchKeys,
    accountAliases: options?.accountAliases,
  };

  const sheets = buildSheetMap(parsed.sheetNames, counts);
  const rowManifest = buildRowManifest(parsed, sheets, {
    existingTransactionHashes: options?.existingTransactionHashes,
    ...dedupIndex,
  });
  const allSheetKeys = sheets.map((s) => s.key as ImportSheetKey);
  const { stats: rowManifestStats, bySheet: rowManifestBySheet } =
    summarizeRowManifest(rowManifest, allSheetKeys);
  const manifestCounts = countsFromManifest(rowManifest);

  return {
    ...manifestCounts,
    totalAum: latestAum ?? (holdingsAum > 0 ? holdingsAum : undefined),
    fileName,
    sheetNames: parsed.sheetNames,
    sheets,
    summary,
    warnings,
    errors,
    rowManifest,
    rowManifestStats,
    rowManifestBySheet,
    transactionAccountKeys: collectTransactionAccountKeys(parsed.transactions),
    transactionAccountCounts: countTransactionsByAccountKey(
      parsed.transactions,
    ),
    transactionDuplicates: countTransactionDuplicates(
      parsed.transactions,
      options?.existingTransactionHashes,
      dedupIndex,
    ),
    sourceAccount: parsed.sourceAccount,
  };
}

export function applyTransactionAccountMapping(
  transactions: ParsedTransaction[],
  mapping: TransactionAccountMapping,
  accountNameById: Map<string, string>,
): ParsedTransaction[] {
  return transactions.map((tx) => {
    const key = transactionAccountKey(tx.accountName);
    const accountId = mapping[key];
    if (!accountId) return tx;
    const accountName = accountNameById.get(accountId);
    if (!accountName || accountName === tx.accountName) return tx;
    // Hash always uses absolute qty (same as parse path) so sell sign never
    // changes the fingerprint after account remap.
    const qtyAbs = Math.abs(Number(tx.quantity));
    return {
      ...tx,
      accountName,
      ...buildImportHashFields({
        date: tx.transactionDate,
        account: accountName,
        symbol: tx.symbol,
        type: tx.transactionType,
        qty: Number.isFinite(qtyAbs) ? qtyAbs : 0,
        price: tx.price,
        externalRef: tx.externalRef,
      }),
    };
  });
}

export function parseWorkbookPreview(
  buffer: ArrayBuffer,
  fileName?: string,
): ImportPreview {
  return toImportPreview(parseWorkbook(buffer), fileName);
}

/** Keeps only rows for tabs the captain chose to import. */
export function filterParsedWorkbook(
  parsed: ParsedWorkbook,
  selectedSheets: ImportSheetKey[],
  sheets: ImportSheetInfo[],
): ParsedWorkbook {
  const selected = new Set(selectedSheets);
  const include = (key: ImportSheetKey) => selected.has(key);

  return {
    ...parsed,
    accounts: include("accounts") ? parsed.accounts : [],
    holdings: include("holdings") ? parsed.holdings : [],
    transactions: include("transactions") ? parsed.transactions : [],
    closedPositions: include("closed") ? parsed.closedPositions : [],
    dividends: include("dividends") ? parsed.dividends : [],
    budgetEntries: include("budget") ? parsed.budgetEntries : [],
    aumSnapshots: include("aum") ? parsed.aumSnapshots : [],
    momentumSignals: include("momentum") ? parsed.momentumSignals : [],
    errors: parsed.errors.filter((error) => {
      const key = resolveSheetKeyFromTab(error.tab, sheets);
      return key != null && selected.has(key);
    }),
    warnings: parsed.warnings.filter((message) => {
      const key = resolveSheetKeyFromWarning(message);
      return key == null || selected.has(key);
    }),
  };
}
