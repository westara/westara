/** Client-safe row integrity audit for import confirm review. */

import { isFiatAccountCurrency } from "@/lib/captain/accounts/account-currency-shared";
import { formatInstrumentIdsLine } from "@/lib/captain/core/identity-shared";
import type {
  ImportRowFlag,
  ImportRowManifestEntry,
  ImportRowStatus,
  ImportSheetInfo,
  ImportSheetKey,
  ImportValidationError,
  ParsedClosedPosition,
  ParsedDividend,
  ParsedHolding,
  ParsedTransaction,
  ParsedWorkbook,
} from "@/lib/captain/core/types";
import {
  auditTransactionDuplicateFlags,
  buildTransactionDedupSets,
  type EconomicMatchIndex,
  type EconomicMatchIndexSnapshot,
  isTransactionImportDuplicate,
} from "@/lib/captain/import/import-dedup-shared";
import {
  instrumentIdentityKey,
  stampInstrumentIdsFromFields,
} from "@/lib/captain/import/import-instrument-map-shared";
import { resolveSheetKeyFromTab } from "@/lib/captain/import/import-sheet-specs-shared";
import {
  parseStockSplitNotes,
  stockSplitSummary,
} from "@/lib/captain/ledger/stock-split-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-identity-shared";

export {
  countsFromManifest,
  filterRowManifest,
  importableRowCount,
  summarizeRowManifest,
} from "@/lib/captain/import/import-row-manifest-shared";

const AMOUNT_TOLERANCE = 0.02;

function relativeDiff(a: number, b: number): number {
  const denom = Math.max(Math.abs(a), Math.abs(b), 1);
  return Math.abs(a - b) / denom;
}

function isFutureDate(isoDate: string): boolean {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(`${isoDate}T00:00:00`);
  return !Number.isNaN(d.getTime()) && d > today;
}

function worstStatus(
  flags: ImportRowFlag[],
  willImport: boolean,
): ImportRowStatus {
  if (!willImport) return "skipped";
  if (flags.some((f) => f.code.startsWith("suspicious_"))) return "suspicious";
  if (flags.length > 0) return "info";
  return "clean";
}

function entryFromFlags(
  sheet: ImportSheetKey,
  row: number,
  summary: string,
  flags: ImportRowFlag[],
  willImport = true,
): ImportRowManifestEntry {
  const status = worstStatus(flags, willImport);
  const imports = willImport && status !== "suspicious" && status !== "skipped";
  return {
    sheet,
    row,
    status,
    flags,
    summary,
    willImport: imports,
  };
}

export function auditTransactionRow(
  tx: ParsedTransaction,
  accountNames: Set<string>,
): ImportRowFlag[] {
  const flags: ImportRowFlag[] = [];

  if (tx.symbolInferredFrom) {
    flags.push({
      code: "info_ticker_inferred",
      message: `Symbol “${tx.symbol}” inferred from “${tx.symbolInferredFrom}”`,
      field: "Symbol",
      params: { symbol: tx.symbol, from: tx.symbolInferredFrom },
    });
  }

  if (!tx.accountName.trim()) {
    flags.push({
      code: "info_account_assignment_required",
      message: "No account in workbook — link to a fleet account before import",
      field: "Account",
    });
  } else if (!accountNames.has(tx.accountName)) {
    flags.push({
      code: "info_workbook_account",
      message: `Workbook account “${tx.accountName}” — link to a fleet account before import`,
      field: "Account",
      params: { account: tx.accountName },
    });
  }

  if (
    (tx.transactionType === "buy" || tx.transactionType === "sell") &&
    tx.quantity === 0
  ) {
    flags.push({
      code: "suspicious_zero_qty",
      message: `${tx.transactionType} with quantity 0`,
      field: "Qty",
      params: { type: tx.transactionType },
    });
  }

  const amountAbs = Math.abs(tx.amount);
  const qtyAbs = Math.abs(tx.quantity);
  const fee = tx.fee ?? 0;
  const tax = tx.tax ?? 0;
  const tradeNotional =
    tx.price != null && qtyAbs > 0 ? qtyAbs * Math.abs(tx.price) : 0;
  /** Net settlement + fees + tax ≈ gross trade value (Volksbank Abrechnungsbetrag). */
  const grossFromSettlement = amountAbs + fee + tax;
  const grossBasis = Math.max(tradeNotional, grossFromSettlement);

  if (
    tradeNotional > 0 &&
    amountAbs > 0 &&
    relativeDiff(tradeNotional, amountAbs) > AMOUNT_TOLERANCE &&
    relativeDiff(tradeNotional, grossFromSettlement) > AMOUNT_TOLERANCE
  ) {
    flags.push({
      code: "suspicious_amount_mismatch",
      message: `Amount ${tx.amount.toFixed(2)} ≠ Qty × Price (${tradeNotional.toFixed(2)})`,
      field: "Amount",
      params: {
        amount: tx.amount.toFixed(2),
        notional: tradeNotional.toFixed(2),
      },
    });
  }

  if (fee > grossBasis && grossBasis > 0) {
    flags.push({
      code: "suspicious_fee_exceeds_amount",
      message: `Fee ${fee.toFixed(2)} exceeds trade value ${grossBasis.toFixed(2)}`,
      field: "Fee",
      params: { fee: fee.toFixed(2), gross: grossBasis.toFixed(2) },
    });
  }
  if (tax > grossBasis && grossBasis > 0) {
    flags.push({
      code: "suspicious_tax_exceeds_amount",
      message: `Tax ${tax.toFixed(2)} exceeds trade value ${grossBasis.toFixed(2)}`,
      field: "Tax",
      params: { tax: tax.toFixed(2), gross: grossBasis.toFixed(2) },
    });
  }

  if (isFutureDate(tx.transactionDate)) {
    flags.push({
      code: "suspicious_future_date",
      message: `Transaction date ${tx.transactionDate} is in the future`,
      field: "Date",
      params: { date: tx.transactionDate },
    });
  }

  if (tx.currency !== "EUR" && tx.fxRate === 1) {
    flags.push({
      code: "info_fx_default",
      message: `Non-EUR currency ${tx.currency} with FX rate 1 — EUR amount may be approximate`,
      field: "FX",
      params: { currency: tx.currency },
    });
  }

  if (tx.transactionType === "stock_split") {
    const splitLabel = tx.name?.trim() || tx.symbol;
    const splitRatio = parseStockSplitNotes(tx.notes);
    flags.push({
      code: splitRatio ? "info_stock_split_ratio" : "info_stock_split",
      message: stockSplitSummary({
        notes: tx.notes,
        quantity: tx.quantity,
        name: tx.name,
        symbol: tx.symbol,
      }),
      params: splitRatio
        ? {
            label: splitLabel,
            ratio: `${splitRatio.fromQty}:${splitRatio.toQty}`,
          }
        : { label: splitLabel },
    });
  }

  return flags;
}

export function auditHoldingRow(h: ParsedHolding): ImportRowFlag[] {
  const flags: ImportRowFlag[] = [];

  const cashHolding =
    h.assetClass === "cash" ||
    isLogbookCashSymbol(h.symbol) ||
    isFiatAccountCurrency(h.symbol);
  if (h.quantity < 0 && !cashHolding) {
    flags.push({
      code: "suspicious_negative_qty",
      message: "Negative quantity",
      field: "Qty",
    });
  }

  if (
    h.lastPrice != null &&
    h.marketValue != null &&
    h.quantity > 0 &&
    relativeDiff(h.quantity * h.lastPrice, h.marketValue) > AMOUNT_TOLERANCE
  ) {
    const expected = (h.quantity * h.lastPrice).toFixed(2);
    flags.push({
      code: "suspicious_market_value_mismatch",
      message: `Market value ${h.marketValue.toFixed(2)} ≠ Qty × Last price (${expected})`,
      field: "Market Value",
      params: {
        marketValue: h.marketValue.toFixed(2),
        expected,
      },
    });
  }

  // qty × avgCost ≈ costBasis only when both are the same currency.
  // Workbook / FX books keep avgCost in trade currency and cost basis in base.
  const holdingCcy = (h.currency ?? "EUR").trim().toUpperCase() || "EUR";
  if (
    holdingCcy === "EUR" &&
    h.avgCost != null &&
    h.costBasis != null &&
    h.quantity > 0 &&
    relativeDiff(h.quantity * h.avgCost, h.costBasis) > AMOUNT_TOLERANCE
  ) {
    const expected = (h.quantity * h.avgCost).toFixed(2);
    flags.push({
      code: "suspicious_cost_basis_mismatch",
      message: `Cost basis ${h.costBasis.toFixed(2)} ≠ Qty × Avg cost (${expected})`,
      field: "Cost Basis",
      params: {
        costBasis: h.costBasis.toFixed(2),
        expected,
      },
    });
  }

  if (h.marketValue == null && h.lastPrice != null) {
    flags.push({
      code: "info_derived_value",
      message: "Market value missing — position may show incomplete totals",
      field: "Market Value",
    });
  }

  return flags;
}

export function auditClosedRow(c: ParsedClosedPosition): ImportRowFlag[] {
  const flags: ImportRowFlag[] = [];

  if (c.openDate && c.closeDate && c.openDate > c.closeDate) {
    flags.push({
      code: "suspicious_close_before_open",
      message: `Close date ${c.closeDate} is before open date ${c.openDate}`,
      field: "Close Date",
      params: { closeDate: c.closeDate, openDate: c.openDate },
    });
  }

  if (
    c.costBasis != null &&
    c.proceeds != null &&
    c.realizedPnl != null &&
    relativeDiff(c.proceeds - c.costBasis, c.realizedPnl) > AMOUNT_TOLERANCE
  ) {
    const expected = (c.proceeds - c.costBasis).toFixed(2);
    flags.push({
      code: "suspicious_realized_pnl_mismatch",
      message: `Realized P&L ${c.realizedPnl.toFixed(2)} ≠ Proceeds − Cost (${expected})`,
      field: "Realized P&L",
      params: {
        pnl: c.realizedPnl.toFixed(2),
        expected,
      },
    });
  }

  if (c.openDate && c.closeDate && c.holdingDays != null) {
    const open = new Date(`${c.openDate}T00:00:00`);
    const close = new Date(`${c.closeDate}T00:00:00`);
    const diff = Math.round(
      (close.getTime() - open.getTime()) / (1000 * 60 * 60 * 24),
    );
    if (Math.abs(diff - c.holdingDays) > 2) {
      flags.push({
        code: "suspicious_holding_days_mismatch",
        message: `Holding days ${c.holdingDays} ≠ date range (${diff} days)`,
        field: "Holding Days",
        params: { days: c.holdingDays, diff },
      });
    }
  }

  return flags;
}

export function auditDividendRow(d: ParsedDividend): ImportRowFlag[] {
  const flags: ImportRowFlag[] = [];
  const withholding = d.withholdingTax ?? 0;
  if (withholding > d.amount && d.amount > 0) {
    flags.push({
      code: "suspicious_withholding_exceeds_gross",
      message: `Withholding ${withholding.toFixed(2)} exceeds gross ${d.amount.toFixed(2)}`,
      field: "Withholding Tax",
      params: {
        withholding: withholding.toFixed(2),
        gross: d.amount.toFixed(2),
      },
    });
  }
  if (isFutureDate(d.paymentDate)) {
    flags.push({
      code: "suspicious_future_payment_date",
      message: `Payment date ${d.paymentDate} is in the future`,
      field: "Date",
      params: { date: d.paymentDate },
    });
  }
  return flags;
}

function skippedEntryFromError(
  error: ImportValidationError,
  sheets: ImportSheetInfo[],
): ImportRowManifestEntry | null {
  const sheet = resolveSheetKeyFromTab(error.tab, sheets);
  if (!sheet) return null;

  const flags: ImportRowFlag[] = [
    {
      code: "skipped_parse_error",
      message: error.message,
      field: error.field,
    },
  ];
  if (error.detail) {
    flags.push({ code: "skipped_context", message: error.detail });
  }

  return {
    sheet,
    row: error.row,
    status: "skipped",
    flags,
    summary: error.detail ?? error.message,
    willImport: false,
  };
}

export type BuildRowManifestOptions = {
  existingTransactionHashes?: ReadonlySet<string>;
  existingEconomicKeyCounts?: ReadonlyMap<string, number>;
  existingEconomicMatchIndex?: EconomicMatchIndex | EconomicMatchIndexSnapshot;
  existingExternalRefs?: ReadonlySet<string>;
  existingExternalRefsBare?: ReadonlySet<string>;
  manualSoftMatchKeys?: ReadonlySet<string>;
  accountAliases?: readonly string[];
};

export function buildRowManifest(
  parsed: ParsedWorkbook,
  sheets: ImportSheetInfo[],
  options?: BuildRowManifestOptions,
): ImportRowManifestEntry[] {
  const accountNames = new Set(parsed.accounts.map((a) => a.name));
  const transactionDedup = buildTransactionDedupSets(
    parsed.transactions,
    options?.existingTransactionHashes,
    {
      existingEconomicKeyCounts: options?.existingEconomicKeyCounts,
      existingEconomicMatchIndex: options?.existingEconomicMatchIndex,
      existingExternalRefs: options?.existingExternalRefs,
      existingExternalRefsBare: options?.existingExternalRefsBare,
      manualSoftMatchKeys: options?.manualSoftMatchKeys,
      accountAliases: options?.accountAliases,
    },
  );
  const entries: ImportRowManifestEntry[] = [];

  for (const error of parsed.errors) {
    const skipped = skippedEntryFromError(error, sheets);
    if (!skipped) continue;
    entries.push(skipped);
  }

  for (const [idx, acct] of parsed.accounts.entries()) {
    entries.push(entryFromFlags("accounts", idx + 2, acct.name, [], true));
  }

  for (const h of parsed.holdings) {
    const flags = auditHoldingRow(h);
    const idLine = formatInstrumentIdsLine({ wkn: h.wkn, isin: h.isin });
    const base = `${h.symbol} · ${h.accountName} · ${h.quantity} @ ${h.marketValue?.toFixed(0) ?? "—"}`;
    entries.push(
      entryFromFlags(
        "holdings",
        h.row,
        idLine ? `${base} · ${idLine}` : base,
        flags,
      ),
    );
  }

  for (const tx of parsed.transactions) {
    const flags = [
      ...auditTransactionRow(tx, accountNames),
      ...auditTransactionDuplicateFlags(tx, transactionDedup),
    ];
    const duplicate = isTransactionImportDuplicate(transactionDedup, tx.row);
    // Ticker / WKN / ISIN live in dedicated columns — keep summary for type · amount · account.
    const summary =
      tx.transactionType === "stock_split"
        ? stockSplitSummary({
            notes: tx.notes,
            quantity: tx.quantity,
            name: tx.name,
            symbol: tx.symbol,
          })
        : [tx.transactionType, `${tx.amountEur.toFixed(2)} EUR`, tx.accountName]
            .filter(Boolean)
            .join(" · ");
    const entry = entryFromFlags(
      "transactions",
      tx.row,
      summary,
      flags,
      !duplicate,
    );
    // Stamp IDs so identityKey + review columns match instrument-map proposals
    // (bank may put WKN/ISIN only in Symbol — promote into dedicated fields).
    const stamped = stampInstrumentIdsFromFields({
      symbol: tx.symbol,
      isin: tx.isin,
      wkn: tx.wkn,
    });
    entry.ticker = tx.symbol;
    entry.securityName = tx.name;
    entry.wkn = stamped.wkn ?? tx.wkn;
    entry.isin = stamped.isin ?? tx.isin;
    entry.identityKey = instrumentIdentityKey({
      symbol: tx.symbol,
      isin: stamped.isin ?? tx.isin,
      wkn: stamped.wkn ?? tx.wkn,
    });
    if (duplicate) {
      entry.status = "skipped";
      entry.willImport = false;
    }
    entries.push(entry);
  }

  for (const c of parsed.closedPositions) {
    const flags = auditClosedRow(c);
    entries.push(
      entryFromFlags(
        "closed",
        c.row,
        `${c.symbol} · closed ${c.closeDate} · P&L ${c.realizedPnl?.toFixed(2) ?? "—"}`,
        flags,
      ),
    );
  }

  for (const d of parsed.dividends) {
    const flags = auditDividendRow(d);
    entries.push(
      entryFromFlags(
        "dividends",
        d.row,
        `${d.symbol} · ${d.amountEur.toFixed(2)} EUR · ${d.accountName}`,
        flags,
      ),
    );
  }

  for (const b of parsed.budgetEntries) {
    entries.push(
      entryFromFlags(
        "budget",
        b.row,
        `${b.year}-${String(b.month).padStart(2, "0")} · ${b.category}`,
        [],
      ),
    );
  }

  let lastAumEntry: ImportRowManifestEntry | null = null;
  for (const a of parsed.aumSnapshots) {
    const entry = entryFromFlags(
      "aum",
      a.row,
      `${a.snapshotDate} · AUM ${a.totalAum.toFixed(0)}`,
      [],
    );
    entries.push(entry);
    lastAumEntry = entry;
  }

  for (const m of parsed.momentumSignals) {
    entries.push(
      entryFromFlags(
        "momentum",
        m.row,
        `${m.symbol} · score ${m.compositeScore}`,
        [],
      ),
    );
  }

  if (parsed.holdings.length > 0 && parsed.aumSnapshots.length > 0) {
    const holdingsTotal = parsed.holdings.reduce(
      (sum, h) => sum + (h.marketValue ?? 0),
      0,
    );
    const latestAum = parsed.aumSnapshots.at(-1)?.totalAum;
    if (
      latestAum != null &&
      holdingsTotal > 0 &&
      relativeDiff(holdingsTotal, latestAum) > 0.05
    ) {
      if (lastAumEntry) {
        lastAumEntry.flags.push({
          code: "suspicious_aum_holdings_drift",
          message: `Latest AUM (${latestAum.toFixed(0)}) differs from holdings total (${holdingsTotal.toFixed(0)}) by >5%`,
          params: {
            aum: latestAum.toFixed(0),
            holdings: holdingsTotal.toFixed(0),
          },
        });
        lastAumEntry.status = worstStatus(lastAumEntry.flags, true);
        lastAumEntry.willImport = lastAumEntry.status !== "suspicious";
      }
    }
  }

  entries.sort((a, b) => {
    if (a.sheet !== b.sheet) return a.sheet.localeCompare(b.sheet);
    return a.row - b.row;
  });

  return entries;
}

/** Drops non-importable rows from parsed data — they stay visible in the manifest only. */
export function excludeNonImportableRows(
  parsed: ParsedWorkbook,
  manifest: ImportRowManifestEntry[],
): ParsedWorkbook {
  const excluded = new Set(
    manifest
      .filter((entry) => !entry.willImport && entry.row > 0)
      .map((entry) => `${entry.sheet}:${entry.row}`),
  );

  if (excluded.size === 0) return parsed;

  const keep = (sheet: ImportSheetKey, row: number) =>
    !excluded.has(`${sheet}:${row}`);

  return {
    ...parsed,
    holdings: parsed.holdings.filter((row) => keep("holdings", row.row)),
    transactions: parsed.transactions.filter((row) =>
      keep("transactions", row.row),
    ),
    closedPositions: parsed.closedPositions.filter((row) =>
      keep("closed", row.row),
    ),
    dividends: parsed.dividends.filter((row) => keep("dividends", row.row)),
    budgetEntries: parsed.budgetEntries.filter((row) =>
      keep("budget", row.row),
    ),
    aumSnapshots: parsed.aumSnapshots.filter((row) => keep("aum", row.row)),
    momentumSignals: parsed.momentumSignals.filter((row) =>
      keep("momentum", row.row),
    ),
    accounts: parsed.accounts.filter((_, idx) => keep("accounts", idx + 2)),
  };
}
