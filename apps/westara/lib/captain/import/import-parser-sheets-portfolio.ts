/** Portfolio sheet parsers: accounts, holdings, transactions, closed, dividends. */

import { mapAccountType } from "@/lib/captain/accounts/accounts-settings-shared";
import type {
  ImportValidationError,
  ParsedAccount,
  ParsedClosedPosition,
  ParsedDividend,
  ParsedHolding,
  ParsedTransaction,
} from "@/lib/captain/core/types";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import { stampInstrumentIdsFromFields } from "@/lib/captain/import/import-instrument-map-shared";
import { mapImportAssetClass } from "@/lib/captain/import/import-instruments-shared";
import {
  parseGermanShareQuantity,
  parseNumber,
} from "@/lib/captain/import/import-parse-shared";
import {
  COL,
  inferAccountMeta,
  isEmptyRow,
  pick,
  pushImportError,
  scoreToSignal,
  str,
  transactionSecurityName,
} from "@/lib/captain/import/import-parser-columns";
import {
  buildImportHashFields,
  mapTransactionType,
  parseExcelDate,
  slugify,
} from "@/lib/captain/import/import-parser-shared";
import { buildTransactionImportIssue } from "@/lib/captain/import/import-preview-shared";
import {
  formatSymbolInferenceWarning,
  resolveTransactionSymbol,
} from "@/lib/captain/import/import-symbol-resolve-shared";
import { resolveImportTransactionAmounts } from "@/lib/captain/import/import-transaction-amounts-shared";
import { normalizeTransactionAmountEur } from "@/lib/captain/reports/transaction-amount-shared";
import {
  normalizeTransactionQuantity,
  openingBalanceKeepsSign,
} from "@/lib/captain/reports/transaction-quantity-shared";

// ─── Sheet aliases (workbook tabs + common variants) ──────────────────────

export function parseAccountsSheet(
  rows: Record<string, unknown>[],
  errors: ImportValidationError[],
  tab: string,
): ParsedAccount[] {
  const out: ParsedAccount[] = [];
  rows.forEach((row, idx) => {
    if (isEmptyRow(row)) return;
    const rowNum = idx + 2;
    const name = str(pick(row, ["Name", "Account", ...COL.account]));
    if (!name) {
      pushImportError(errors, {
        tab,
        row: rowNum,
        field: "Name",
        message: "Missing account name",
        severity: "warning",
        fix: "Add a Name for each account row or remove blank lines.",
      });
      return;
    }
    const meta = inferAccountMeta(name);
    out.push({
      name,
      slug: slugify(name),
      accountType:
        mapAccountType(str(pick(row, COL.type)), name) ?? meta.accountType,
      ownerLabel: str(pick(row, COL.owner)) ?? meta.ownerLabel,
      nativeCurrency: (str(pick(row, COL.currency)) ?? "EUR")
        .slice(0, 3)
        .toUpperCase(),
      sortOrder: out.length,
    });
  });
  return out;
}

export function mergeAccounts(
  explicit: ParsedAccount[],
  discoveredNames: string[],
): ParsedAccount[] {
  const byName = new Map<string, ParsedAccount>();
  for (const a of explicit) byName.set(a.name, a);
  for (const name of discoveredNames) {
    if (!byName.has(name)) {
      const meta = inferAccountMeta(name);
      byName.set(name, {
        name,
        slug: slugify(name),
        accountType: meta.accountType,
        ownerLabel: meta.ownerLabel,
        nativeCurrency: "EUR",
        sortOrder: byName.size,
      });
    }
  }
  return [...byName.values()].sort((a, b) => a.sortOrder - b.sortOrder);
}

export function parseHoldingsSheet(
  rows: Record<string, unknown>[],
  errors: ImportValidationError[],
  tab: string,
): ParsedHolding[] {
  const out: ParsedHolding[] = [];
  rows.forEach((row, idx) => {
    if (isEmptyRow(row)) return;
    const rowNum = idx + 2;
    const symbol = str(pick(row, COL.symbol));
    const accountName = str(pick(row, COL.account));
    if (!symbol || !accountName) {
      pushImportError(errors, {
        tab,
        row: rowNum,
        message: "Holdings row missing Symbol or Account",
        fix: "Both Symbol and Account are required on every holdings row.",
      });
      return;
    }
    const quantity = parseGermanShareQuantity(pick(row, COL.qty));
    if (quantity == null) {
      pushImportError(errors, {
        tab,
        row: rowNum,
        field: "Qty",
        message: "Invalid quantity",
        fix: "Enter a positive number in the Qty column.",
      });
      return;
    }
    const momentumScore = parseNumber(pick(row, COL.score));
    const holdingSymbol = symbol.toUpperCase();
    const holdingIds = stampInstrumentIdsFromFields({
      symbol: holdingSymbol,
      isin: str(pick(row, COL.isin)),
      wkn: str(pick(row, COL.wkn)),
    });
    out.push({
      symbol: holdingSymbol,
      name: str(pick(row, COL.name)),
      isin: holdingIds.isin ?? undefined,
      wkn: holdingIds.wkn ?? undefined,
      accountName,
      assetClass: mapImportAssetClass(
        str(pick(row, COL.assetClass)),
        symbol,
        null,
        mapAccountType(undefined, accountName),
      ),
      quantity,
      avgCost: parseNumber(pick(row, COL.avgCost)),
      costBasis: parseNumber(pick(row, COL.costBasis)),
      lastPrice: parseNumber(pick(row, COL.lastPrice)),
      marketValue: parseNumber(pick(row, COL.marketValue)),
      unrealizedPnl: parseNumber(pick(row, COL.unrealizedPnl)),
      unrealizedPct: parseNumber(pick(row, COL.unrealizedPct)),
      weightPct: parseNumber(pick(row, COL.weightPct)),
      sector: str(pick(row, COL.sector)),
      roic: parseNumber(pick(row, COL.roic)),
      ev: parseNumber(pick(row, COL.ev)),
      ebitda: parseNumber(pick(row, COL.ebitda)),
      notes: str(pick(row, COL.notes)),
      momentumScore,
      momentumSignal:
        momentumScore != null ? scoreToSignal(momentumScore) : undefined,
      row: rowNum,
    });
  });
  return out;
}

export function parseTransactionsSheet(
  rows: Record<string, unknown>[],
  errors: ImportValidationError[],
  warnings: string[],
  tab: string,
  knownAccounts: string[] = [],
  holdings: ParsedHolding[] = [],
): ParsedTransaction[] {
  const out: ParsedTransaction[] = [];
  rows.forEach((row, idx) => {
    if (isEmptyRow(row)) return;
    const rowNum = idx + 2;
    const accountName = str(pick(row, COL.account));
    const symbolRaw = str(pick(row, COL.symbol));
    const nameRaw = str(pick(row, COL.name));
    const typeRaw = str(pick(row, COL.type));
    const dateRaw = pick(row, COL.date);
    const transactionType = mapTransactionType(typeRaw);
    const transactionDate = parseExcelDate(dateRaw);

    const resolved = resolveTransactionSymbol({
      symbolRaw,
      nameRaw,
      isinRaw: str(pick(row, COL.isin)),
      wknRaw: str(pick(row, COL.wkn)),
      accountName,
      holdings,
    });

    if (!resolved.ok || !transactionType || !transactionDate) {
      const issue = buildTransactionImportIssue({
        accountName,
        symbol: resolved.ok ? resolved.symbol : undefined,
        securityName: !resolved.ok ? resolved.label : resolved.inferredFrom,
        tickerCandidates: !resolved.ok ? resolved.candidates : undefined,
        typeRaw,
        hasTransactionType: Boolean(transactionType),
        transactionDate,
        dateRaw,
        knownAccounts,
      });
      pushImportError(errors, { tab, row: rowNum, ...issue });
      return;
    }

    if (resolved.suggested && resolved.inferredFrom) {
      warnings.push(
        formatSymbolInferenceWarning(
          tab,
          rowNum,
          resolved.symbol,
          resolved.inferredFrom,
          resolved.source,
        ),
      );
    }

    const symbol = resolved.symbol;
    // Promote ISIN/WKN out of Symbol when dedicated columns are empty so
    // identity keys and instrument setup stay complete after captain remaps.
    const stampedIds = stampInstrumentIdsFromFields({
      symbol,
      isin: str(pick(row, COL.isin)),
      wkn: str(pick(row, COL.wkn)),
    });

    const quantity = parseGermanShareQuantity(pick(row, COL.qty)) ?? 0;
    const price = parseNumber(pick(row, COL.price));
    const amount = parseNumber(pick(row, COL.amount));
    const amountEurCol = parseNumber(pick(row, COL.amountEur));
    const fxParsed = parseNumber(pick(row, COL.fx));
    const currency = (str(pick(row, COL.currency)) ?? DEFAULT_PORTFOLIO_BASE)
      .slice(0, 3)
      .toUpperCase();

    const resolvedAmounts = resolveImportTransactionAmounts({
      amount,
      amountEurCol,
      fxParsed,
      quantity,
      price,
      currency,
      baseCurrency: DEFAULT_PORTFOLIO_BASE,
    });

    if (
      resolvedAmounts.amountEur == null ||
      Number.isNaN(resolvedAmounts.amountEur)
    ) {
      errors.push({ tab, row: rowNum, message: "Invalid transaction amount" });
      return;
    }

    const fxRate = resolvedAmounts.fxRate;
    const signedAmountEur = normalizeTransactionAmountEur(
      transactionType,
      resolvedAmounts.amountEur,
    );
    const signedAmount = normalizeTransactionAmountEur(
      transactionType,
      resolvedAmounts.amount,
    );
    const signedQuantity = normalizeTransactionQuantity(
      transactionType,
      quantity,
      {
        keepOpeningSign: openingBalanceKeepsSign({ symbol }),
      },
    );

    out.push({
      accountName: accountName || "",
      symbol,
      name: transactionSecurityName(nameRaw, symbol, resolved.inferredFrom),
      symbolInferredFrom: resolved.inferredFrom,
      isin: stampedIds.isin ?? undefined,
      wkn: stampedIds.wkn ?? undefined,
      assetType: str(pick(row, COL.assetType)),
      transactionType,
      quantity: signedQuantity,
      price,
      amount: signedAmount,
      fee: parseNumber(pick(row, COL.fee)) ?? 0,
      tax: parseNumber(pick(row, COL.tax)) ?? 0,
      currency,
      fxRate,
      amountEur: signedAmountEur,
      feeBase: (parseNumber(pick(row, COL.fee)) ?? 0) * fxRate,
      taxBase: (parseNumber(pick(row, COL.tax)) ?? 0) * fxRate,
      transactionDate,
      exchange: str(pick(row, COL.exchange)) || undefined,
      notes: str(pick(row, COL.notes)),
      ...buildImportHashFields({
        date: transactionDate,
        account: accountName || "",
        symbol,
        type: transactionType,
        qty: quantity,
        price,
        externalRef: str(pick(row, COL.externalRef)),
      }),
      row: rowNum,
    });
  });
  return out;
}

export function parseClosedSheet(
  rows: Record<string, unknown>[],
  errors: ImportValidationError[],
  tab: string,
): ParsedClosedPosition[] {
  const out: ParsedClosedPosition[] = [];
  rows.forEach((row, idx) => {
    if (isEmptyRow(row)) return;
    const rowNum = idx + 2;
    const accountName = str(pick(row, COL.account));
    const symbol = str(pick(row, COL.symbol));
    const closeDate = parseExcelDate(pick(row, COL.closeDate));
    const quantity = parseGermanShareQuantity(pick(row, COL.qty));

    if (!accountName || !symbol || !closeDate || quantity == null) {
      errors.push({
        tab,
        row: rowNum,
        message: "Closed position missing Account, Symbol, Close Date, or Qty",
      });
      return;
    }

    out.push({
      accountName,
      symbol: symbol.toUpperCase(),
      quantity,
      openDate: parseExcelDate(pick(row, COL.openDate)),
      closeDate,
      openPrice: parseNumber(pick(row, COL.openPrice)),
      closePrice: parseNumber(pick(row, COL.closePrice)),
      costBasis: parseNumber(pick(row, COL.costBasis)),
      proceeds: parseNumber(pick(row, COL.proceeds)),
      realizedPnl: parseNumber(pick(row, COL.realizedPnl)),
      realizedPct: parseNumber(pick(row, COL.realizedPct)),
      holdingDays: parseNumber(pick(row, COL.holdingDays)) as
        | number
        | undefined,
      notes: str(pick(row, COL.notes)),
      row: rowNum,
    });
  });
  return out;
}

export function parseDividendsSheet(
  rows: Record<string, unknown>[],
  errors: ImportValidationError[],
  tab: string,
): ParsedDividend[] {
  const out: ParsedDividend[] = [];
  rows.forEach((row, idx) => {
    if (isEmptyRow(row)) return;
    const rowNum = idx + 2;
    const accountName = str(pick(row, COL.account));
    const symbol = str(pick(row, COL.symbol));
    const paymentDate = parseExcelDate(pick(row, COL.paymentDate));
    const amount = parseNumber(pick(row, COL.amount));
    const currency = (str(pick(row, COL.currency)) ?? "EUR")
      .slice(0, 3)
      .toUpperCase();

    if (!accountName || !symbol || !paymentDate || amount == null) {
      errors.push({
        tab,
        row: rowNum,
        message: "Dividend missing Account, Symbol, Payment Date, or Amount",
      });
      return;
    }

    // Provisional base amount: EUR dividends are 1:1. Non-EUR is converted at
    // persist time via historical FX (same as transaction import). Keep native
    // amount for hashing after conversion — do not treat USD units as EUR.
    const amountEur = currency === "EUR" ? amount : amount;

    out.push({
      accountName,
      symbol: symbol.toUpperCase(),
      paymentDate,
      amount,
      currency,
      amountEur,
      withholdingTax: parseNumber(pick(row, COL.withholdingTax)),
      notes: str(pick(row, COL.notes)),
      row: rowNum,
    });
  });
  return out;
}
