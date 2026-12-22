/**
 * IBKR Activity Flex / Activity Statement CSV → Captain logbook rows.
 *
 * Same skip + `ibkr:` identity as native Flex connect.
 */

import {
  type IbkrFlexCashTx,
  type IbkrFlexTrade,
  mapIbkrFlexCashTx,
  mapIbkrFlexTrade,
} from "@/lib/captain/ibkr-connect/ibkr-connect-ingest-shared";
import { parseNumber } from "@/lib/captain/import/import-parse-shared";
import type { BrokerTransactionRow } from "@/lib/captain/import/parsers/broker-workbook-shared";
import {
  type ParsedCsvTable,
  parseCsvText,
} from "@/lib/captain/import/parsers/generic-csv-mapper";
import {
  emptyIbkrSkipCounts,
  type IbkrSkipCounts,
  isIbkrSkippedTradeDetail,
  normalizeIbkrAccountId,
  parseIbkrFlexDate,
  totalIbkrSkipped,
} from "@/lib/captain/import/parsers/ibkr-identity-shared";
import { parseBrokerDate } from "@/lib/captain/import/parsers/parse-date-shared";

export type { IbkrSkipCounts } from "@/lib/captain/import/parsers/ibkr-identity-shared";
export {
  emptyIbkrSkipCounts,
  IBKR_EXTERNAL_REF_PREFIX,
  ibkrImportIdentity,
  isIbkrImportExternalRef,
  totalIbkrSkipped,
} from "@/lib/captain/import/parsers/ibkr-identity-shared";

export type IbkrParseResult = {
  rows: BrokerTransactionRow[];
  skipped: IbkrSkipCounts;
};

function flattenHeader(value: string): string {
  return value
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeHeader(value: string): string {
  return flattenHeader(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function pickField(row: Record<string, string>, aliases: string[]): string {
  const map = new Map(
    Object.keys(row).map((key) => [normalizeHeader(key), key]),
  );
  for (const alias of aliases) {
    const hit = map.get(normalizeHeader(alias));
    if (hit) return (row[hit] ?? "").trim();
  }
  return "";
}

export function isIbkrCsv(text: string): boolean {
  const sample = text.slice(0, 16_000).toLowerCase();
  if (sample.includes("interactive brokers") || sample.includes("ibkr")) {
    return (
      sample.includes("ibexecid") ||
      sample.includes("tradeid") ||
      sample.includes("asset class") ||
      sample.includes("assetcategory") ||
      sample.includes("clientaccountid")
    );
  }
  const hasAccount =
    sample.includes("clientaccountid") || sample.includes("accountid");
  const hasExec =
    sample.includes("ibexecid") || sample.includes("ib execution");
  const hasAsset =
    sample.includes("assetclass") ||
    sample.includes("asset class") ||
    sample.includes("asset category");
  if (hasAccount && hasExec && hasAsset) return true;
  if (
    sample.includes("trades,header") &&
    sample.includes("datadiscriminator")
  ) {
    return true;
  }
  return false;
}

function rowDate(row: Record<string, string>): string | null {
  const raw = pickField(row, [
    "TradeDate",
    "DateTime",
    "Date/Time",
    "ReportDate",
    "SettleDate",
    "Date",
  ]);
  return parseIbkrFlexDate(raw) ?? parseBrokerDate(raw);
}

function toTrade(row: Record<string, string>): IbkrFlexTrade | null {
  const accountId = normalizeIbkrAccountId(
    pickField(row, ["ClientAccountID", "AccountId", "AccountID", "Account"]),
  );
  if (!accountId) return null;
  const date = rowDate(row);
  if (!date) return null;
  return {
    accountId,
    symbol: pickField(row, ["Symbol", "UnderlyingSymbol"]),
    name: pickField(row, ["Description", "Name"]) || undefined,
    isin: pickField(row, ["ISIN"]) || undefined,
    conId: pickField(row, ["Conid", "ConID", "ContractID"]) || undefined,
    assetCategory: pickField(row, [
      "AssetClass",
      "Asset Category",
      "AssetCategory",
    ]),
    buySell: pickField(row, ["Buy/Sell", "BuySell", "Code"]),
    quantity: Number(parseNumber(pickField(row, ["Quantity", "Qty"])) ?? 0),
    tradePrice:
      Number(
        parseNumber(pickField(row, ["TradePrice", "Price", "T. Price"])) ?? 0,
      ) || undefined,
    commission:
      Number(
        parseNumber(
          pickField(row, ["IBCommission", "Commission", "Comm/Fee"]),
        ) ?? 0,
      ) || undefined,
    currency: (
      pickField(row, ["CurrencyPrimary", "Currency", "Ccy"]) || "USD"
    ).toUpperCase(),
    fxRateToBase:
      Number(parseNumber(pickField(row, ["FXRateToBase", "FX Rate"])) ?? 0) ||
      undefined,
    tradeDate: date,
    ibExecId:
      pickField(row, ["IBExecID", "IBExecId", "ExecID", "IBExecutionID"]) ||
      undefined,
    tradeId: pickField(row, ["TradeID", "TradeId"]) || undefined,
    openClose:
      pickField(row, ["Open/CloseIndicator", "OpenClose", "Code"]) || undefined,
    levelOfDetail:
      pickField(row, ["LevelOfDetail", "DataDiscriminator", "Section"]) ||
      undefined,
  };
}

function toCash(row: Record<string, string>): IbkrFlexCashTx | null {
  const accountId = normalizeIbkrAccountId(
    pickField(row, ["ClientAccountID", "AccountId", "AccountID", "Account"]),
  );
  const transactionId = pickField(row, [
    "TransactionID",
    "TransactionId",
    "TradeID",
  ]);
  const date = rowDate(row);
  if (!accountId || !transactionId || !date) return null;
  return {
    accountId,
    type: pickField(row, ["Type", "Description", "Transaction Type"]),
    amount: Number(
      parseNumber(pickField(row, ["Amount", "Proceeds", "Cash"])) ?? 0,
    ),
    currency: (
      pickField(row, ["CurrencyPrimary", "Currency"]) || "USD"
    ).toUpperCase(),
    fxRateToBase:
      Number(parseNumber(pickField(row, ["FXRateToBase", "FX Rate"])) ?? 0) ||
      undefined,
    symbol: pickField(row, ["Symbol"]) || undefined,
    isin: pickField(row, ["ISIN"]) || undefined,
    name: pickField(row, ["Description"]) || undefined,
    date,
    transactionId,
  };
}

function isCashRow(row: Record<string, string>): boolean {
  const disc = pickField(row, ["DataDiscriminator", "Section"]).toLowerCase();
  if (disc.includes("cash")) return true;
  const type = pickField(row, ["Type", "Transaction Type"]).toLowerCase();
  return (
    type.includes("deposit") ||
    type.includes("withdrawal") ||
    type.includes("dividend") ||
    type.includes("interest")
  );
}

function isTradeRow(row: Record<string, string>): boolean {
  const disc = pickField(row, [
    "DataDiscriminator",
    "Section",
    "LevelOfDetail",
  ]);
  if (isIbkrSkippedTradeDetail(disc)) return false;
  const lower = disc.toLowerCase();
  if (lower.includes("trade") || lower === "data" || lower.includes("exec")) {
    return Boolean(
      pickField(row, ["IBExecID", "TradeID", "Buy/Sell", "Quantity"]),
    );
  }
  return Boolean(
    pickField(row, ["IBExecID", "TradeID"]) &&
      pickField(row, ["AssetClass", "Asset Category", "Buy/Sell"]),
  );
}

export function parseIbkrCsvWithMeta(
  text: string,
  defaultAccount = "Interactive Brokers",
): IbkrParseResult {
  const table: ParsedCsvTable = parseCsvText(text);
  const skipped = emptyIbkrSkipCounts();
  const rows: BrokerTransactionRow[] = [];
  const accountName = defaultAccount;
  const seen = new Set<string>();

  for (const raw of table.rows) {
    const row: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw)) {
      row[flattenHeader(key)] = value;
    }
    if (isCashRow(row) && !isTradeRow(row)) {
      const cash = toCash(row);
      if (!cash) continue;
      const mapped = mapIbkrFlexCashTx(
        cash,
        accountName,
        cash.accountId,
        skipped,
      );
      const ref = mapped?.["External Ref"];
      if (mapped && ref && !seen.has(ref)) {
        seen.add(ref);
        rows.push(mapped);
      }
      continue;
    }
    if (!isTradeRow(row) && !pickField(row, ["IBExecID", "TradeID"])) continue;
    const trade = toTrade(row);
    if (!trade) continue;
    const mapped = mapIbkrFlexTrade(
      trade,
      accountName,
      trade.accountId,
      skipped,
    );
    const ref = mapped?.["External Ref"];
    if (mapped && ref && !seen.has(ref)) {
      seen.add(ref);
      rows.push(mapped);
    }
  }

  if (rows.length === 0 && totalIbkrSkipped(skipped) === 0) {
    throw new Error("No importable IBKR rows found");
  }
  return { rows, skipped };
}

export function parseIbkrCsv(
  text: string,
  defaultAccount = "Interactive Brokers",
): BrokerTransactionRow[] {
  return parseIbkrCsvWithMeta(text, defaultAccount).rows;
}

export function formatIbkrParseMessage(result: IbkrParseResult): string {
  const skipped = totalIbkrSkipped(result.skipped);
  if (skipped <= 0) {
    return `IBKR CSV — ${result.rows.length} transactions mapped`;
  }
  return `IBKR CSV — ${result.rows.length} transactions mapped, ${skipped} options/futures/shorts/other skipped`;
}
