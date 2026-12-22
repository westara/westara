/**
 * eToro Account Activity / Closed Positions CSV → Captain logbook rows.
 *
 * Destination is always depot Activity (never Istwerte). Same skip as native
 * connect: leverage > 1, copy-trading, shorts, unidentifiable rows. Lev-1
 * CFDs persist (`BTC.CFD` / `{TICKER}.CFD`).
 *
 * Identity (`External Ref`, later cousin for live sync):
 *   etoro:pos:{positionId}:open
 *   etoro:pos:{positionId}:close
 *   etoro:div:{positionId}:{yyyy-mm-dd}
 *   etoro:cash:{deposit|withdrawal}:{yyyy-mm-dd}:{amountMinor}
 *
 * Persist still SHA256-hashes fields including that ref (same as Volksbank
 * order ids). Do not write ISIN/WKN into Ticker nickname when a catalog
 * ticker exists.
 */

import {
  classifyEtoroLot,
  resolveEtoroTradeSymbol,
} from "@/lib/captain/etoro-connect/etoro-lot-policy-shared";
import { parseNumber } from "@/lib/captain/import/import-parse-shared";
import { suggestCaptainTicker } from "@/lib/captain/import/import-symbol-resolve-shared";
import type { BrokerTransactionRow } from "@/lib/captain/import/parsers/broker-workbook-shared";
import {
  type EtoroSkipCounts,
  type EtoroSkipReason,
  emptyEtoroSkipCounts,
  etoroImportIdentity,
} from "@/lib/captain/import/parsers/etoro-identity-shared";
import {
  type ParsedCsvTable,
  parseCsvText,
} from "@/lib/captain/import/parsers/generic-csv-mapper";
import { parseBrokerDate } from "@/lib/captain/import/parsers/parse-date-shared";
import { parseOptionalIsin } from "@/lib/captain/pricing/instrument-shared";

export type {
  EtoroSkipCounts,
  EtoroSkipReason,
} from "@/lib/captain/import/parsers/etoro-identity-shared";
export {
  ETORO_EXTERNAL_REF_PREFIX,
  emptyEtoroSkipCounts,
  etoroImportIdentity,
  isEtoroImportExternalRef,
} from "@/lib/captain/import/parsers/etoro-identity-shared";

export type EtoroParseResult = {
  rows: BrokerTransactionRow[];
  skipped: EtoroSkipCounts;
};

const EMPTY_SKIPS: EtoroSkipCounts = emptyEtoroSkipCounts();

const CASH_SYMBOL = "CASH";

function flattenHeader(value: string): string {
  return value
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeHeader(value: string): string {
  return flattenHeader(value)
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss");
}

function flattenTable(table: ParsedCsvTable): ParsedCsvTable {
  const headers = table.headers.map(flattenHeader);
  const rows = table.rows.map((row) => {
    const next: Record<string, string> = {};
    for (const [key, value] of Object.entries(row)) {
      next[flattenHeader(key)] = value;
    }
    return next;
  });
  return { ...table, headers, rows };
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

function isBlankToken(value: string): boolean {
  const v = value.trim();
  return !v || v === "-" || v === "—" || v.toLowerCase() === "n/a";
}

export function isEtoroCsv(text: string): boolean {
  const sample = text.slice(0, 12_000).toLowerCase();
  if (sample.includes("etoro")) return true;
  const hasPositionId =
    sample.includes("position id") || sample.includes("positionid");
  const hasOpenRate = sample.includes("open rate");
  const hasCloseRate = sample.includes("close rate");
  const hasCopiedFrom = sample.includes("copied from");
  const hasAssetType = sample.includes("asset type");
  const hasLeverage = sample.includes("leverage");
  const hasDetails = sample.includes("details") && sample.includes("units");
  if (hasPositionId && (hasOpenRate || hasCloseRate || hasCopiedFrom)) {
    return true;
  }
  if (hasOpenRate && hasCloseRate && (hasLeverage || hasAssetType)) {
    return true;
  }
  if (hasDetails && hasOpenRate && hasCloseRate) return true;
  return false;
}

export function totalEtoroSkipped(skipped: EtoroSkipCounts): number {
  return skipped.cfd + skipped.leverage + skipped.copy + skipped.unmapped;
}

export function formatEtoroParseMessage(result: EtoroParseResult): string {
  const skipped = totalEtoroSkipped(result.skipped);
  if (skipped <= 0) {
    return `eToro CSV — ${result.rows.length} transactions mapped`;
  }
  return `eToro CSV — ${result.rows.length} transactions mapped, ${skipped} CFD/leverage/copy rows skipped`;
}

function parseEtoroDate(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const withoutTime = trimmed.replace(
    /[ T]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?.*$/i,
    "",
  );
  const dmy = withoutTime.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (dmy && Number(dmy[1]) > 12) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    const iso = `${year.toString().padStart(4, "0")}-${month.toString().padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
    return Number.isNaN(Date.parse(iso)) ? null : iso;
  }
  return parseBrokerDate(withoutTime) ?? parseBrokerDate(trimmed);
}

function parseLeverage(raw: string): number {
  if (isBlankToken(raw)) return 1;
  const v = raw.trim().toLowerCase().replace(/x/g, "");
  const ratio = v.match(/^(\d+(?:[.,]\d+)?)\s*:\s*(\d+(?:[.,]\d+)?)$/);
  if (ratio) {
    const left = parseNumber(ratio[1]);
    const right = parseNumber(ratio[2]);
    if (left == null || right == null || right === 0) return 1;
    const multiple = left >= right ? left / right : right / left;
    return multiple;
  }
  return parseNumber(v) ?? 1;
}

function csvSettlementType(
  assetType: string,
  typeRaw: string,
  details: string,
): string | undefined {
  const blob = `${assetType} ${typeRaw} ${details}`.toLowerCase();
  if (blob.includes("cfd")) return "cfd";
  if (assetType.toLowerCase().includes("crypto")) return "real";
  return undefined;
}

function csvDirection(typeRaw: string, details: string): "long" | "short" {
  const blob = `${typeRaw} ${details}`.toLowerCase();
  return blob.includes("short") ? "short" : "long";
}

const TICKER_STOPWORDS = new Set([
  "buy",
  "sell",
  "long",
  "short",
  "stocks",
  "stock",
  "etf",
  "etfs",
  "cfd",
  "crypto",
  "open",
  "close",
]);

function resolveCsvLot(input: {
  isin: string;
  details: string;
  instrument: string;
  assetType: string;
  typeRaw: string;
  leverage: number;
  copiedFrom: string;
}): {
  skip: EtoroSkipReason | null;
  resolved: { symbol: string; name: string; isin?: string } | null;
} {
  const base = resolveSymbol({
    isin: input.isin,
    details: input.details,
    instrument: input.instrument,
  });
  const lot = {
    symbol: base?.symbol ?? input.instrument,
    name: input.details || input.instrument,
    isin: base?.isin ?? input.isin,
    leverage: input.leverage,
    settlementType: csvSettlementType(
      input.assetType,
      input.typeRaw,
      input.details,
    ),
    direction: csvDirection(input.typeRaw, input.details),
    socialTradeId: isBlankToken(input.copiedFrom) ? null : 1,
    assetType: input.assetType,
  };
  const skip = classifyEtoroLot(lot);
  if (skip) return { skip, resolved: null };
  return {
    skip: null,
    resolved: resolveEtoroTradeSymbol(lot) ?? base,
  };
}

function resolveSymbol(input: {
  isin: string;
  details: string;
  instrument: string;
}): { symbol: string; name: string; isin?: string } | null {
  const isin = parseOptionalIsin(input.isin) ?? "";
  const name = (input.details || input.instrument).trim();
  const tickerToken =
    name
      .split(/[/\-|]/)
      .map((part) => part.trim())
      .find(
        (part) =>
          /^[A-Z][A-Z0-9.]{0,9}$/i.test(part) &&
          part.length <= 10 &&
          !TICKER_STOPWORDS.has(part.toLowerCase()),
      ) ?? "";
  const suggested = suggestCaptainTicker({
    symbol: tickerToken || input.instrument,
    isin,
    name,
  });
  const symbol = suggested || isin;
  if (!symbol) return null;
  return {
    symbol,
    name: name || symbol,
    isin: isin || undefined,
  };
}

function money(raw: string): number | undefined {
  if (isBlankToken(raw)) return undefined;
  const n = parseNumber(raw);
  return n == null ? undefined : n;
}

function absMoney(raw: string): number | undefined {
  const n = money(raw);
  return n == null ? undefined : Math.abs(n);
}

function amountMinor(value: number): number {
  return Math.round(Math.abs(value) * 100);
}

function bumpSkip(skipped: EtoroSkipCounts, reason: EtoroSkipReason): void {
  skipped[reason] += 1;
}

function isClosedPositionsTable(headers: string[]): boolean {
  const normalized = headers.map(normalizeHeader);
  const hasOpenDate = normalized.some((h) => h.includes("open date"));
  const hasCloseDate = normalized.some((h) => h.includes("close date"));
  return hasOpenDate && hasCloseDate;
}

function rowPositionId(row: Record<string, string>): string {
  return pickField(row, [
    "Position ID",
    "PositionID",
    "Ticket",
    "NWA ID",
    "NWA",
  ]);
}

function mapActivityType(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  if (!v) return null;
  if (
    v.includes("profit/loss") ||
    v.includes("profit loss") ||
    v.includes("close position") ||
    v === "close"
  ) {
    return "Sell";
  }
  if (v.includes("open position") || v === "open") return "Buy";
  if (v.includes("dividend")) return "Dividend";
  if (v.includes("deposit") || v.includes("einzahlung")) return "Transfer In";
  if (v.includes("withdraw") || v.includes("auszahlung")) {
    return "Transfer Out";
  }
  if (
    v.includes("rollover") ||
    v.includes("overnight") ||
    v.includes("fee") ||
    v.includes("adjustment") ||
    v.includes("interest")
  ) {
    return null;
  }
  return null;
}

function parseActivityRow(
  row: Record<string, string>,
  defaultAccount: string,
  skipped: EtoroSkipCounts,
): BrokerTransactionRow[] {
  const typeRaw = pickField(row, ["Type", "Action"]);
  const mapped = mapActivityType(typeRaw);
  if (!mapped) {
    const t = typeRaw.toLowerCase();
    if (
      t.includes("copy") ||
      t.includes("cfd") ||
      t.includes("crypto") ||
      t.includes("rollover")
    ) {
      bumpSkip(
        skipped,
        t.includes("copy")
          ? "copy"
          : t.includes("cfd") || t.includes("crypto")
            ? "cfd"
            : "unmapped",
      );
    }
    return [];
  }

  const date =
    parseEtoroDate(pickField(row, ["Date", "Close Date", "Open Date"])) ?? null;
  if (!date) return [];

  const details = pickField(row, ["Details", "Instrument", "Asset", "Name"]);
  const assetType = pickField(row, [
    "Asset type",
    "Asset Type",
    "Type of Trade",
  ]);
  const copiedFrom = pickField(row, [
    "Copied From",
    "Copy Trader Name",
    "Copied from",
  ]);
  const isin = pickField(row, ["ISIN"]);
  const leverage = parseLeverage(pickField(row, ["Leverage"]));
  const units = absMoney(pickField(row, ["Units", "Amount of Shares"])) ?? 0;
  const currency =
    pickField(row, ["Currency"]).toUpperCase().slice(0, 3) || "USD";
  const positionId = rowPositionId(row);
  const openRate = absMoney(pickField(row, ["Open Rate"]));
  const closeRate = absMoney(pickField(row, ["Close Rate"]));
  const amount = absMoney(pickField(row, ["Amount", "Amount in (USD)"]));

  if (mapped === "Transfer In" || mapped === "Transfer Out") {
    const cashKind = mapped === "Transfer In" ? "deposit" : "withdrawal";
    const cashAmount = amount ?? 0;
    if (cashAmount <= 0) return [];
    return [
      {
        Date: date,
        Account: defaultAccount,
        Symbol: CASH_SYMBOL,
        Name: details || mapped,
        Type: mapped,
        Qty: cashAmount,
        Price: 1,
        Amount: cashAmount,
        Fee: 0,
        Tax: 0,
        Currency: currency,
        Notes: details || undefined,
        "External Ref": etoroImportIdentity({
          kind: "cash",
          id: positionId || `${date}-${cashKind}`,
          cashKind,
          date,
          amountMinor: amountMinor(cashAmount),
        }),
      },
    ];
  }

  const { skip, resolved } = resolveCsvLot({
    isin,
    details,
    instrument: details,
    assetType,
    typeRaw,
    leverage,
    copiedFrom,
  });
  if (skip) {
    bumpSkip(skipped, skip);
    return [];
  }
  if (!resolved) {
    bumpSkip(skipped, "unmapped");
    return [];
  }

  if (mapped === "Dividend") {
    const divAmount = amount ?? 0;
    if (divAmount <= 0) return [];
    const divId = positionId || `${resolved.symbol}-${date}`;
    return [
      {
        Date: date,
        Account: defaultAccount,
        Symbol: resolved.symbol,
        Name: resolved.name,
        Type: "Dividend",
        Qty: units,
        Price: undefined,
        Amount: divAmount,
        Fee: 0,
        Tax: 0,
        Currency: currency,
        ISIN: resolved.isin,
        "Asset Type": assetType || undefined,
        "External Ref": etoroImportIdentity({
          kind: "div",
          id: divId,
          date,
        }),
      },
    ];
  }

  const isSell = mapped === "Sell";
  const price = isSell ? (closeRate ?? openRate) : (openRate ?? closeRate);
  const qty = units;
  if (qty <= 0) {
    bumpSkip(skipped, "unmapped");
    return [];
  }
  const notional =
    price != null && qty > 0 ? Math.abs(qty * price) : (amount ?? 0);
  const id = positionId || `${resolved.symbol}-${date}-${mapped}`;
  return [
    {
      Date: date,
      Account: defaultAccount,
      Symbol: resolved.symbol,
      Name: resolved.name,
      Type: mapped,
      Qty: qty,
      Price: price,
      Amount: notional || amount,
      Fee: 0,
      Tax: 0,
      Currency: currency,
      ISIN: resolved.isin,
      "Asset Type": assetType || undefined,
      "External Ref": etoroImportIdentity({
        kind: "pos",
        id,
        leg: isSell ? "close" : "open",
      }),
    },
  ];
}

function parseClosedPositionRow(
  row: Record<string, string>,
  defaultAccount: string,
  skipped: EtoroSkipCounts,
): BrokerTransactionRow[] {
  const openDate = parseEtoroDate(
    pickField(row, ["Open Date", "Open Date Time"]),
  );
  const closeDate = parseEtoroDate(
    pickField(row, ["Close Date", "Close Date Time"]),
  );
  if (!openDate || !closeDate) return [];

  const details = pickField(row, ["Details", "Instrument", "Asset", "Name"]);
  const assetType = pickField(row, [
    "Asset type",
    "Asset Type",
    "Type of Trade",
  ]);
  const typeRaw = pickField(row, ["Type", "Type of Trade", "Action"]);
  const copiedFrom = pickField(row, [
    "Copied From",
    "Copy Trader Name",
    "Copied from",
  ]);
  const isin = pickField(row, ["ISIN"]);
  const leverage = parseLeverage(pickField(row, ["Leverage"]));
  const units = absMoney(pickField(row, ["Units"])) ?? 0;
  const currency =
    pickField(row, ["Currency"]).toUpperCase().slice(0, 3) || "USD";
  const positionId = rowPositionId(row);
  const openRate = absMoney(pickField(row, ["Open Rate"]));
  const closeRate = absMoney(pickField(row, ["Close Rate"]));
  const rollover = money(
    pickField(row, ["Rollover Fees and Dividends", "Rollover Fees", "Fees"]),
  );

  const { skip, resolved } = resolveCsvLot({
    isin,
    details,
    instrument: details,
    assetType,
    typeRaw,
    leverage,
    copiedFrom,
  });
  if (skip) {
    bumpSkip(skipped, skip);
    return [];
  }
  if (!resolved || units <= 0) {
    bumpSkip(skipped, "unmapped");
    return [];
  }

  const id = positionId || `${resolved.symbol}-${openDate}-${closeDate}`;
  const openAmount =
    openRate != null
      ? Math.abs(units * openRate)
      : absMoney(pickField(row, ["Amount"]));
  const closeAmount =
    closeRate != null ? Math.abs(units * closeRate) : openAmount;
  const closeFee = rollover != null && rollover < 0 ? Math.abs(rollover) : 0;

  const openRow: BrokerTransactionRow = {
    Date: openDate,
    Account: defaultAccount,
    Symbol: resolved.symbol,
    Name: resolved.name,
    Type: "Buy",
    Qty: units,
    Price: openRate,
    Amount: openAmount,
    Fee: 0,
    Tax: 0,
    Currency: currency,
    ISIN: resolved.isin,
    "Asset Type": assetType || undefined,
    "External Ref": etoroImportIdentity({ kind: "pos", id, leg: "open" }),
  };
  const closeRow: BrokerTransactionRow = {
    Date: closeDate,
    Account: defaultAccount,
    Symbol: resolved.symbol,
    Name: resolved.name,
    Type: "Sell",
    Qty: units,
    Price: closeRate,
    Amount: closeAmount,
    Fee: closeFee,
    Tax: 0,
    Currency: currency,
    ISIN: resolved.isin,
    "Asset Type": assetType || undefined,
    "External Ref": etoroImportIdentity({ kind: "pos", id, leg: "close" }),
  };
  return [openRow, closeRow];
}

export function parseEtoroCsv(
  text: string,
  defaultAccount = "eToro",
): BrokerTransactionRow[] {
  return parseEtoroCsvWithMeta(text, defaultAccount).rows;
}

export function parseEtoroCsvWithMeta(
  text: string,
  defaultAccount = "eToro",
): EtoroParseResult {
  const table = flattenTable(parseCsvText(text));
  const skipped: EtoroSkipCounts = { ...EMPTY_SKIPS };
  const closedMode = isClosedPositionsTable(table.headers);
  const rows: BrokerTransactionRow[] = [];

  for (const row of table.rows) {
    const mapped = closedMode
      ? parseClosedPositionRow(row, defaultAccount, skipped)
      : parseActivityRow(row, defaultAccount, skipped);
    rows.push(...mapped);
  }

  if (rows.length === 0) {
    throw new Error(
      "No importable eToro rows — leverage, copy-trading, and shorts are skipped",
    );
  }

  return { rows, skipped };
}

export const ETORO_CSV_TEMPLATE = [
  "Date,Type,Details,Amount,Units,Open Rate,Close Rate,Spread,Profit,Position ID,Asset type,ISIN,Leverage,Copied From,Currency",
  "2026-01-15,Open Position,Apple,1500.00,10,150.00,0,0,0,1001,Stocks,US0378331005,1,,USD",
  "2026-02-20,Profit/Loss of Trade,Apple,1620.00,10,150.00,162.00,0,120.00,1001,Stocks,US0378331005,1,,USD",
  "2026-02-20,Dividend,Apple,25.00,10,0,0,0,25.00,1001,Stocks,US0378331005,1,,USD",
  "2026-01-02,Deposit,Bank Transfer,2000.00,0,0,0,0,0,,, ,1,,USD",
].join("\n");
