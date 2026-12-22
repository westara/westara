/** Robinhood CSV detection and row helpers. Client-safe. No network calls. */

import type { BrokerTransactionRow } from "@/lib/captain/import/parsers/broker-workbook-shared";
import {
  type ParsedCsvTable,
  parseCsvText,
} from "@/lib/captain/import/parsers/generic-csv-mapper";
import { parseBrokerDate } from "@/lib/captain/import/parsers/parse-date-shared";
import {
  type RobinhoodBook,
  robinhoodImportIdentity,
} from "@/lib/captain/import/parsers/robinhood-identity-shared";

export type RobinhoodFormat = "us_activity" | "us_crypto" | "eu";

export const CASH = "CASH";

const KNOWN_COINS = new Set([
  "BTC",
  "ETH",
  "DOGE",
  "SOL",
  "LTC",
  "BCH",
  "ETC",
  "SHIB",
  "AVAX",
  "LINK",
  "UNI",
  "XLM",
  "ADA",
  "DOT",
  "MATIC",
  "POL",
  "AAVE",
  "COMP",
  "XTZ",
  "ATOM",
  "XRP",
  "BNB",
  "PEPE",
  "BONK",
  "WIF",
]);

const FIAT = new Set(["EUR", "USD", "GBP", "CHF", "CAD", "AUD"]);

export type Draft = {
  book: RobinhoodBook;
  account: string;
  date: string;
  code: string;
  symbol: string;
  qty: number;
  amount: number;
  row: BrokerTransactionRow;
};

function foldHeader(value: string): string {
  return value
    .replace(/[\r\n]+/g, " ")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss");
}

export function foldToken(value: string): string {
  return foldHeader(value)
    .replace(/é|è|ê|ë/g, "e")
    .replace(/á|à|â|ã/g, "a")
    .replace(/í|ì|î/g, "i")
    .replace(/ó|ò|ô/g, "o")
    .replace(/ú|ù|û/g, "u")
    .replace(/ñ/g, "n")
    .replace(/ç/g, "c")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function rawLines(text: string): string[] {
  let raw = text.replace(/^\uFEFF/, "");
  raw = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (raw.endsWith("\n")) raw = raw.slice(0, -1);
  return raw.split("\n");
}

function headerLines(text: string): string[] {
  return rawLines(text)
    .map((line) => foldHeader(line))
    .filter((line) => line.length > 0);
}

function lineHas(line: string, parts: string[]): boolean {
  return parts.every((part) => line.includes(part));
}

export function isUsActivityLine(line: string): boolean {
  return lineHas(line, ["activity date", "trans code"]);
}

export function isUsCryptoLine(line: string): boolean {
  const average =
    lineHas(line, ["average price", "side", "symbol", "quantity"]) ||
    lineHas(line, ["average price", "side", "symbol", "qty"]);
  const extension = lineHas(line, [
    "action",
    "details",
    "fees",
    "symbol",
    "quantity",
    "price",
  ]);
  return average || extension;
}

export function isEuLine(line: string): boolean {
  const hasType = /\b(type|typ|art|tipo)\b/.test(line);
  const hasAsset =
    line.includes("asset") ||
    line.includes("symbol") ||
    line.includes("coin") ||
    line.includes("instrument");
  const hasQty =
    line.includes("amount") ||
    line.includes("quantity") ||
    line.includes("qty") ||
    line.includes("menge") ||
    line.includes("betrag");
  // "asset" alone also matches Coinbase. Require a Robinhood Europe marker.
  const signal =
    line.includes("fiat currency") ||
    line.includes("fee currency") ||
    line.includes("waehrung") ||
    line.includes("robinhood");
  return hasType && hasAsset && hasQty && signal;
}

/** Quantity column on the Europe header. Amount/Betrag is not a quantity. */
export function euFileHasQuantityColumn(text: string): boolean {
  const header = headerLines(text).find(isEuLine);
  if (!header) return false;
  return /\b(quantity|qty|units|menge)\b/.test(header);
}

export function detectRobinhoodFormat(
  text: string,
  _filename?: string,
): RobinhoodFormat | null {
  const lines = headerLines(text);
  if (lines.some(isUsActivityLine)) return "us_activity";
  if (lines.some(isUsCryptoLine)) return "us_crypto";
  if (lines.some(isEuLine)) return "eu";
  return null;
}

export function isRobinhoodCsv(text: string, filename?: string): boolean {
  return detectRobinhoodFormat(text, filename) != null;
}

export function parseAccountingNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-" || trimmed === "—" || trimmed === "n/a") {
    return null;
  }
  let negative = false;
  let body = trimmed;
  if (body.startsWith("(") && body.endsWith(")")) {
    negative = true;
    body = body.slice(1, -1).trim();
  }
  if (body.startsWith("-") || body.startsWith("−")) {
    negative = true;
    body = body.slice(1).trim();
  }
  body = body.replace(/[$€£]/g, "").replace(/\s/g, "");
  if (!body) return null;
  if (body.includes(",") && body.includes(".")) {
    if (body.lastIndexOf(",") > body.lastIndexOf(".")) {
      body = body.replace(/\./g, "").replace(",", ".");
    } else {
      body = body.replace(/,/g, "");
    }
  } else if (body.includes(",")) {
    const parts = body.split(",");
    const thousands =
      parts.length > 1 &&
      parts.every((part) => /^\d+$/.test(part)) &&
      parts.slice(1).every((part) => part.length === 3);
    body = thousands ? parts.join("") : body.replace(",", ".");
  }
  const value = Number(body);
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
}

function isoFromParts(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const iso = `${year.toString().padStart(4, "0")}-${month
    .toString()
    .padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
  const check = new Date(`${iso}T00:00:00Z`);
  if (
    Number.isNaN(check.getTime()) ||
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return iso;
}

export function parseRobinhoodDate(
  value: string,
  dayFirst = false,
): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const withoutTime = trimmed.replace(
    /[ T]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?.*$/i,
    "",
  );
  const slash = withoutTime.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (slash) {
    const first = Number(slash[1]);
    const second = Number(slash[2]);
    let year = Number(slash[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    // Europe files are day-first. US files stay month-first unless the
    // first number cannot be a month.
    if (dayFirst || first > 12) {
      return isoFromParts(year, second, first);
    }
  }
  return parseBrokerDate(withoutTime) ?? parseBrokerDate(trimmed);
}

const PAIR_QUOTES = ["USDT", "USD", "EUR", "GBP", "CHF", "CAD", "AUD"] as const;

export function cleanSymbol(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const upper = trimmed.toUpperCase().replace(/\s+/g, "");
  const dashed = upper.replace(
    new RegExp(`[-/](?:${PAIR_QUOTES.join("|")})$`, "i"),
    "",
  );
  if (dashed !== upper) return dashed;
  for (const quote of PAIR_QUOTES) {
    if (!upper.endsWith(quote) || upper.length <= quote.length) continue;
    const stem = upper.slice(0, -quote.length);
    if (KNOWN_COINS.has(stem)) return stem;
  }
  return upper;
}

export function isKnownCoin(symbol: string): boolean {
  return KNOWN_COINS.has(cleanSymbol(symbol));
}

export function isFiat(symbol: string): boolean {
  return FIAT.has(cleanSymbol(symbol));
}

export function qtyToken(qty: number): string {
  if (!Number.isFinite(qty)) return "0";
  const rounded = Math.round(Math.abs(qty) * 1e8) / 1e8;
  return rounded === 0 ? "0" : String(rounded);
}

function moneyMinor(amount: number): string {
  return String(Math.round(Math.abs(amount) * 100));
}

/** Cent rounding so qty × price matches the cash amount we store. */
function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function pickField(
  row: Record<string, string>,
  aliases: string[],
): string {
  const map = new Map(Object.keys(row).map((key) => [foldHeader(key), key]));
  for (const alias of aliases) {
    const hit = map.get(foldHeader(alias));
    if (hit) return (row[hit] ?? "").trim();
  }
  return "";
}

function isDelimiterOnly(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  return trimmed
    .split(/[,;\t]/)
    .every((cell) => cell.replace(/^"|"$/g, "").trim() === "");
}

export function countEmptyDataLines(
  text: string,
  headerMatch: (line: string) => boolean,
): number {
  const lines = rawLines(text);
  const headerIdx = lines.findIndex((line) => headerMatch(foldHeader(line)));
  if (headerIdx < 0) return 0;
  let empty = 0;
  for (const line of lines.slice(headerIdx + 1)) {
    if (isDelimiterOnly(line)) empty += 1;
  }
  return empty;
}

export function usAccountName(base: string, accountType: string): string {
  const type = accountType.trim().replace(/\s+/g, " ");
  if (!type || /^individual$/i.test(type)) return base;
  if (base.toLowerCase().endsWith(type.toLowerCase())) return base;
  return `${base} ${type}`;
}

export function splitFactor(description: string): number | null {
  const match = description.match(
    /(\d+(?:[.,]\d+)?)\s*(?:-\s*for\s*-|for|:|-)\s*(\d+(?:[.,]\d+)?)/i,
  );
  if (!match) return null;
  const left = parseAccountingNumber(match[1] ?? "");
  const right = parseAccountingNumber(match[2] ?? "");
  if (left == null || right == null || right === 0 || left === right) {
    return null;
  }
  return left / right;
}

export function splitShareCounts(
  quantity: number,
  factor: number,
): { from: number; to: number } | null {
  if (!(factor > 0) || factor === 1 || !(quantity > 0)) return null;
  const to = Math.round(quantity * 1e8) / 1e8;
  const from = Math.round((quantity / factor) * 1e8) / 1e8;
  if (!(from > 0) || from === to) return null;
  return { from, to };
}

export function stampRefs(drafts: Draft[]): BrokerTransactionRow[] {
  const seen = new Map<string, number>();
  return drafts.map((draft) => {
    const qty = qtyToken(draft.qty);
    const amountMinor = moneyMinor(draft.amount);
    const fingerprint = [
      draft.book,
      draft.account,
      draft.date,
      draft.code,
      draft.symbol,
      qty,
      amountMinor,
    ].join("|");
    const occurrence = (seen.get(fingerprint) ?? 0) + 1;
    seen.set(fingerprint, occurrence);
    return {
      ...draft.row,
      "External Ref": robinhoodImportIdentity({
        book: draft.book,
        account: draft.account,
        date: draft.date,
        code: draft.code,
        symbol: draft.symbol,
        qty,
        amountMinor,
        occurrence,
      }),
    };
  });
}

export function readTable(text: string, markers: string[]): ParsedCsvTable {
  return parseCsvText(text, { headerMarkers: markers });
}

export function activityMarkers(): string[] {
  return ["activity date", "trans code"];
}

export function cryptoMarkers(text: string): string[] {
  const lower = text.toLowerCase();
  if (lower.includes("average_price")) return ["average_price", "quantity"];
  if (lower.includes("average price")) return ["average price", "quantity"];
  return ["action", "quantity", "price"];
}

export function euMarkers(text: string): string[] {
  const lower = text.toLowerCase();
  if (lower.includes("fiat currency")) return ["fiat currency"];
  if (lower.includes("fee currency")) return ["fee currency"];
  if (lower.includes("transaction date")) return ["transaction date"];
  return ["asset"];
}

export function pushDraft(
  drafts: Draft[],
  input: {
    book: RobinhoodBook;
    account: string;
    date: string;
    code: string;
    symbol: string;
    qty: number;
    amount: number;
    type: string;
    price?: number;
    fee?: number;
    currency: string;
    assetType?: string;
    name?: string;
    notes?: string;
  },
): void {
  const amount = roundMoney(input.amount);
  const row: BrokerTransactionRow = {
    Date: input.date,
    Account: input.account,
    Symbol: input.symbol,
    Type: input.type,
    Amount: amount,
    Currency: input.currency,
  };
  if (input.qty > 0) row.Qty = input.qty;
  if (input.price != null && Number.isFinite(input.price))
    row.Price = input.price;
  if (input.fee != null && input.fee > 0) row.Fee = input.fee;
  if (input.assetType) row["Asset Type"] = input.assetType;
  if (input.name) row.Name = input.name;
  if (input.notes) row.Notes = input.notes;
  drafts.push({
    book: input.book,
    account: input.account,
    date: input.date,
    code: input.code,
    symbol: input.symbol,
    qty: input.qty,
    amount,
    row,
  });
}
