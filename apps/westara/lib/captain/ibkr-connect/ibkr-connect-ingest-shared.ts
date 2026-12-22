/**
 * Map Flex XML / CSV-normalized trades onto BrokerTransactionRow + `ibkr:` identity.
 */

import { findXmlTagAttrs } from "@/lib/captain/ibkr-connect/ibkr-flex-xml-shared";
import { suggestCaptainTicker } from "@/lib/captain/import/import-symbol-resolve-shared";
import type { BrokerTransactionRow } from "@/lib/captain/import/parsers/broker-workbook-shared";
import {
  addIsoDays,
  classifyIbkrAssetCategory,
  emptyIbkrSkipCounts,
  type IbkrSkipCounts,
  type IbkrSkipReason,
  ibkrImportIdentity,
  ibkrIsoToCompactDate,
  isIbkrCashReportCurrency,
  isIbkrLiveAccountId,
  isIbkrPaperAccountId,
  isIbkrPersistableAsset,
  isIbkrPersistableExecutionDetail,
  isIbkrPersistableOpenPositionDetail,
  isIbkrSkippedShort,
  isIbkrSkippedTradeDetail,
  normalizeIbkrAccountId,
  normalizeIbkrBuySell,
  normalizeIbkrDetailToken,
  parseIbkrFlexDate,
} from "@/lib/captain/import/parsers/ibkr-identity-shared";
import { parseOptionalIsin } from "@/lib/captain/pricing/instrument-shared";

export type {
  IbkrSkipCounts,
  IbkrSkipReason,
} from "@/lib/captain/import/parsers/ibkr-identity-shared";
export {
  emptyIbkrSkipCounts,
  ibkrImportIdentity,
  isIbkrImportExternalRef,
  isIbkrLiveAccountId,
  isIbkrPaperAccountId,
  parseIbkrFlexDate,
} from "@/lib/captain/import/parsers/ibkr-identity-shared";

const CASH_SYMBOL = "CASH";
const FLEX_WINDOW_DAYS = 365;

export type IbkrFlexTrade = {
  accountId: string;
  symbol: string;
  name?: string;
  isin?: string;
  conId?: string;
  assetCategory: string;
  buySell: string;
  quantity: number;
  tradePrice?: number;
  commission?: number;
  currency: string;
  fxRateToBase?: number;
  tradeDate: string;
  ibExecId?: string;
  tradeId?: string;
  openClose?: string;
  levelOfDetail?: string;
};

export type IbkrFlexCashTx = {
  accountId: string;
  type: string;
  amount: number;
  currency: string;
  fxRateToBase?: number;
  symbol?: string;
  isin?: string;
  name?: string;
  date: string;
  transactionId: string;
};

export type IbkrFlexCashReport = {
  accountId: string;
  currency: string;
  settledCash: number;
  levelOfDetail?: string;
};

export type IbkrFlexOpenPosition = {
  accountId: string;
  symbol: string;
  assetCategory: string;
  quantity: number;
  isin?: string;
  conId?: string;
  levelOfDetail?: string;
};

export type IbkrFlexStatement = {
  accountIds: string[];
  liveAccountIds: string[];
  hasTradesSection: boolean;
  hasCashTransactionsSection: boolean;
  hasCashReportSection: boolean;
  hasOpenPositionsSection: boolean;
  trades: IbkrFlexTrade[];
  cashTransactions: IbkrFlexCashTx[];
  cashReport: IbkrFlexCashReport[];
  openPositions: IbkrFlexOpenPosition[];
};

function attr(row: Record<string, string>, ...keys: string[]): string {
  const map = new Map(Object.keys(row).map((key) => [key.toLowerCase(), key]));
  for (const key of keys) {
    const hit = map.get(key.toLowerCase());
    const value = hit ? row[hit]?.trim() : "";
    if (value) return value;
  }
  return "";
}

function num(raw: string): number {
  const n = Number(String(raw).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

function bump(skipped: IbkrSkipCounts, reason: IbkrSkipReason): void {
  skipped[reason] += 1;
}

export function parseIbkrFlexStatementXml(xml: string): IbkrFlexStatement {
  const statementAttrs = findXmlTagAttrs(xml, "FlexStatement");
  const accountIds = [
    ...new Set(
      statementAttrs
        .map((row) => normalizeIbkrAccountId(attr(row, "accountId")))
        .filter(Boolean),
    ),
  ];
  const tradesRaw = findXmlTagAttrs(xml, "Trade");
  const cashRaw = findXmlTagAttrs(xml, "CashTransaction");
  const cashReportRaw = findXmlTagAttrs(xml, "CashReportCurrency");
  const openRaw = findXmlTagAttrs(xml, "OpenPosition");

  const trades: IbkrFlexTrade[] = tradesRaw.map((row) => ({
    accountId: normalizeIbkrAccountId(attr(row, "accountId")),
    symbol: attr(row, "symbol", "localSymbol"),
    name: attr(row, "description") || undefined,
    isin: attr(row, "isin") || undefined,
    conId: attr(row, "conid", "conId") || undefined,
    assetCategory: attr(row, "assetCategory", "assetClass"),
    buySell: attr(row, "buySell"),
    quantity: num(attr(row, "quantity")),
    tradePrice: num(attr(row, "tradePrice")) || undefined,
    commission: num(attr(row, "ibCommission", "commission")) || undefined,
    currency: (attr(row, "currency", "currencyPrimary") || "USD").toUpperCase(),
    fxRateToBase: num(attr(row, "fxRateToBase")) || undefined,
    tradeDate:
      parseIbkrFlexDate(attr(row, "tradeDate", "dateTime", "reportDate")) ?? "",
    ibExecId: attr(row, "ibExecID", "ibExecId", "execID") || undefined,
    tradeId: attr(row, "tradeID", "tradeId") || undefined,
    openClose: attr(row, "openCloseIndicator", "openClose") || undefined,
    levelOfDetail: attr(row, "levelOfDetail") || undefined,
  }));

  const cashTransactions: IbkrFlexCashTx[] = cashRaw.map((row) => ({
    accountId: normalizeIbkrAccountId(attr(row, "accountId")),
    type: attr(row, "type"),
    amount: num(attr(row, "amount")),
    currency: (attr(row, "currency", "currencyPrimary") || "USD").toUpperCase(),
    fxRateToBase: num(attr(row, "fxRateToBase")) || undefined,
    symbol: attr(row, "symbol") || undefined,
    isin: attr(row, "isin") || undefined,
    name: attr(row, "description") || undefined,
    date:
      parseIbkrFlexDate(attr(row, "dateTime", "reportDate", "settleDate")) ??
      "",
    transactionId: attr(row, "transactionID", "transactionId", "tradeID"),
  }));

  const cashReport: IbkrFlexCashReport[] = cashReportRaw.map((row) => ({
    accountId: normalizeIbkrAccountId(attr(row, "accountId")),
    currency: (attr(row, "currency", "currencyPrimary") || "USD").toUpperCase(),
    settledCash: num(
      attr(row, "settledCash", "endingSettledCash", "endingCash"),
    ),
    levelOfDetail: attr(row, "levelOfDetail") || undefined,
  }));

  const openPositions: IbkrFlexOpenPosition[] = openRaw.map((row) => ({
    accountId: normalizeIbkrAccountId(attr(row, "accountId")),
    symbol: attr(row, "symbol"),
    assetCategory: attr(row, "assetCategory", "assetClass"),
    quantity: num(attr(row, "position", "quantity")),
    isin: attr(row, "isin") || undefined,
    conId: attr(row, "conid", "conId") || undefined,
    levelOfDetail: attr(row, "levelOfDetail") || undefined,
  }));

  const fromRows = [
    ...trades.map((t) => t.accountId),
    ...cashTransactions.map((t) => t.accountId),
    ...cashReport.map((t) => t.accountId),
    ...openPositions.map((t) => t.accountId),
  ].filter(Boolean);
  const allIds = [...new Set([...accountIds, ...fromRows])];

  return {
    accountIds: allIds,
    liveAccountIds: allIds.filter(isIbkrLiveAccountId),
    hasTradesSection: /<Trades\b/i.test(xml) || trades.length > 0,
    hasCashTransactionsSection:
      /<CashTransactions\b/i.test(xml) || cashTransactions.length > 0,
    hasCashReportSection: /<CashReport\b/i.test(xml) || cashReport.length > 0,
    hasOpenPositionsSection:
      /<OpenPositions\b/i.test(xml) || openPositions.length > 0,
    trades,
    cashTransactions,
    cashReport,
    openPositions,
  };
}

function resolveTradeSymbol(input: {
  symbol?: string | null;
  isin?: string | null;
  name?: string | null;
}): { symbol: string; name: string; isin?: string } | null {
  const isin = parseOptionalIsin(input.isin ?? "") ?? undefined;
  const raw = (input.symbol ?? "").trim();
  if (!raw && !isin) return null;
  const suggested = suggestCaptainTicker({
    symbol: raw || undefined,
    isin,
    name: input.name ?? undefined,
  });
  const symbol = (suggested || raw || isin || "").trim().toUpperCase();
  if (!symbol) return null;
  return {
    symbol,
    name: (input.name ?? "").trim() || symbol,
    isin,
  };
}

export function mapIbkrFlexTrade(
  trade: IbkrFlexTrade,
  accountName: string,
  linkedAccountId: string,
  skipped: IbkrSkipCounts,
): BrokerTransactionRow | null {
  const accountId = normalizeIbkrAccountId(trade.accountId);
  if (accountId !== normalizeIbkrAccountId(linkedAccountId)) {
    bump(skipped, "unmapped");
    return null;
  }
  if (isIbkrPaperAccountId(accountId)) {
    bump(skipped, "unmapped");
    return null;
  }
  if (
    isIbkrSkippedTradeDetail(trade.levelOfDetail) ||
    !isIbkrPersistableExecutionDetail(trade.levelOfDetail)
  ) {
    bump(skipped, "unmapped");
    return null;
  }
  const assetSkip = classifyIbkrAssetCategory(trade.assetCategory);
  if (assetSkip) {
    bump(skipped, assetSkip);
    return null;
  }
  if (
    isIbkrSkippedShort({
      buySell: trade.buySell,
      quantity: trade.quantity,
      openClose: trade.openClose,
    })
  ) {
    bump(skipped, "shorts");
    return null;
  }
  const resolved = resolveTradeSymbol(trade);
  if (!resolved) {
    bump(skipped, "unmapped");
    return null;
  }
  const date = parseIbkrFlexDate(trade.tradeDate);
  if (!date) {
    bump(skipped, "unmapped");
    return null;
  }
  const ref = ibkrImportIdentity({
    accountId,
    ibExecId: trade.ibExecId,
    tradeId: trade.tradeId,
  });
  if (!ref) {
    bump(skipped, "unmapped");
    return null;
  }
  const qty = Math.abs(Number(trade.quantity ?? 0));
  if (!(qty > 0)) {
    bump(skipped, "unmapped");
    return null;
  }
  const side = normalizeIbkrBuySell(trade.buySell);
  const type = side === "SELL" ? "Sell" : "Buy";
  const price =
    trade.tradePrice != null && Number.isFinite(trade.tradePrice)
      ? Math.abs(trade.tradePrice)
      : undefined;
  const fee = trade.commission != null ? Math.abs(trade.commission) : 0;
  return {
    Date: date,
    Account: accountName,
    Symbol: resolved.symbol,
    Name: resolved.name,
    Type: type,
    Qty: qty,
    Price: price,
    Amount: price != null ? qty * price : undefined,
    Fee: fee,
    Tax: 0,
    Currency: trade.currency || "USD",
    "FX Rate": trade.fxRateToBase,
    ISIN: resolved.isin,
    "External Ref": ref,
  };
}

function classifyIbkrCashType(
  raw: string,
):
  | "dividend"
  | "deposit"
  | "withdrawal"
  | "interest_in"
  | "interest_out"
  | null {
  const t = raw.trim().toLowerCase();
  if (!t) return null;
  if (t.includes("dividend") || t.includes("payment in lieu"))
    return "dividend";
  if (t.includes("withholding")) return null;
  if (t.includes("deposit") || t === "deposits") return "deposit";
  if (t.includes("withdrawal") || t === "withdrawals") return "withdrawal";
  if (
    t.includes("broker interest received") ||
    t.includes("interest received")
  ) {
    return "interest_in";
  }
  if (t.includes("broker interest paid") || t.includes("interest paid")) {
    return "interest_out";
  }
  return null;
}

export function mapIbkrFlexCashTx(
  row: IbkrFlexCashTx,
  accountName: string,
  linkedAccountId: string,
  skipped: IbkrSkipCounts,
): BrokerTransactionRow | null {
  const accountId = normalizeIbkrAccountId(row.accountId);
  if (accountId !== normalizeIbkrAccountId(linkedAccountId)) {
    bump(skipped, "unmapped");
    return null;
  }
  const kind = classifyIbkrCashType(row.type);
  if (!kind) {
    bump(skipped, "unmapped");
    return null;
  }
  const date = parseIbkrFlexDate(row.date);
  const ref = ibkrImportIdentity({
    accountId,
    transactionId: row.transactionId,
  });
  if (!date || !ref) {
    bump(skipped, "unmapped");
    return null;
  }
  const amount = Math.abs(Number(row.amount ?? 0));
  if (!(amount > 0)) {
    bump(skipped, "unmapped");
    return null;
  }
  if (kind === "dividend") {
    const resolved = resolveTradeSymbol(row) ?? {
      symbol: (row.symbol ?? CASH_SYMBOL).trim() || CASH_SYMBOL,
      name: row.name ?? "Dividend",
      isin: parseOptionalIsin(row.isin ?? "") ?? undefined,
    };
    return {
      Date: date,
      Account: accountName,
      Symbol: resolved.symbol,
      Name: resolved.name,
      Type: "Dividend",
      Qty: 0,
      Price: 0,
      Amount: amount,
      Fee: 0,
      Tax: 0,
      Currency: row.currency || "USD",
      "FX Rate": row.fxRateToBase,
      ISIN: resolved.isin,
      "External Ref": ref,
    };
  }
  const isOut = kind === "withdrawal" || kind === "interest_out";
  return {
    Date: date,
    Account: accountName,
    Symbol: CASH_SYMBOL,
    Name: row.name || row.type,
    Type: isOut ? "Transfer Out" : "Transfer In",
    Qty: amount,
    Price: 1,
    Amount: amount,
    Fee: 0,
    Tax: 0,
    Currency: row.currency || "USD",
    "FX Rate": row.fxRateToBase,
    "External Ref": ref,
  };
}

export function mapIbkrFlexStatement(input: {
  statement: IbkrFlexStatement;
  accountName: string;
  linkedAccountId: string;
}): { rows: BrokerTransactionRow[]; skipped: IbkrSkipCounts } {
  const skipped = emptyIbkrSkipCounts();
  const rows: BrokerTransactionRow[] = [];
  for (const trade of input.statement.trades) {
    const row = mapIbkrFlexTrade(
      trade,
      input.accountName,
      input.linkedAccountId,
      skipped,
    );
    if (row) rows.push(row);
  }
  for (const cash of input.statement.cashTransactions) {
    const row = mapIbkrFlexCashTx(
      cash,
      input.accountName,
      input.linkedAccountId,
      skipped,
    );
    if (row) rows.push(row);
  }
  return { rows, skipped };
}

export function ingestibleIbkrOpenQty(
  positions: readonly IbkrFlexOpenPosition[],
  linkedAccountId: string,
): number {
  const linked = normalizeIbkrAccountId(linkedAccountId);
  let qty = 0;
  for (const pos of positions) {
    if (normalizeIbkrAccountId(pos.accountId) !== linked) continue;
    if (!isIbkrPersistableOpenPositionDetail(pos.levelOfDetail)) continue;
    if (!isIbkrPersistableAsset(pos.assetCategory)) continue;
    const n = Number(pos.quantity ?? 0);
    if (Number.isFinite(n) && n > 0) qty += n;
  }
  return qty;
}

export function ibkrHistoryWindow(input: {
  todayIso: string;
  cursorMinDate: string | null;
}): { fd: string; td: string; oldestIso: string } | null {
  const today = parseIbkrFlexDate(input.todayIso);
  if (!today) return null;
  const cursor = parseIbkrFlexDate(input.cursorMinDate);
  const tdIso = cursor ? addIsoDays(cursor, -1) : today;
  if (tdIso < "2000-01-01") return null;
  const fdIso = addIsoDays(tdIso, -(FLEX_WINDOW_DAYS - 1));
  return {
    fd: ibkrIsoToCompactDate(fdIso),
    td: ibkrIsoToCompactDate(tdIso),
    oldestIso: fdIso,
  };
}

export type IbkrHistoryFetchWindow = {
  fd: string;
  td: string;
  oldestIso: string;
  kind: "latest" | "backfill";
};

/** Latest 365-day window, plus one older window from the stored cursor. */
export function ibkrHistoryWindowsToFetch(input: {
  todayIso: string;
  cursorMinDate: string | null;
}): IbkrHistoryFetchWindow[] {
  const latest = ibkrHistoryWindow({
    todayIso: input.todayIso,
    cursorMinDate: null,
  });
  if (!latest) return [];
  const out: IbkrHistoryFetchWindow[] = [{ ...latest, kind: "latest" }];
  const backfill = ibkrHistoryWindow({
    todayIso: input.todayIso,
    cursorMinDate: input.cursorMinDate,
  });
  if (backfill && backfill.td !== latest.td) {
    out.push({ ...backfill, kind: "backfill" });
  }
  return out;
}

function ibkrCashReportDetailRank(row: IbkrFlexCashReport): number {
  const detail = normalizeIbkrDetailToken(row.levelOfDetail);
  if (!detail || detail === "CURRENCY") return 2;
  if (detail === "SUMMARY") return 1;
  return 0;
}

export function ibkrFlexCashReportForAccount(
  rows: readonly IbkrFlexCashReport[],
  linkedAccountId: string,
): IbkrFlexCashReport[] {
  const linked = normalizeIbkrAccountId(linkedAccountId);
  const byCcy = new Map<string, IbkrFlexCashReport>();
  for (const row of rows) {
    if (normalizeIbkrAccountId(row.accountId) !== linked) continue;
    if (!Number.isFinite(row.settledCash)) continue;
    if (!isIbkrCashReportCurrency(row.currency)) continue;
    const currency = row.currency.trim().toUpperCase();
    const prev = byCcy.get(currency);
    if (
      !prev ||
      ibkrCashReportDetailRank(row) >= ibkrCashReportDetailRank(prev)
    ) {
      byCcy.set(currency, { ...row, currency });
    }
  }
  return [...byCcy.values()];
}
