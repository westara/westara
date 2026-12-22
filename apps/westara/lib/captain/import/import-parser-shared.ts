/**
 * Pure import-parser helpers (hash, type map, excel dates).
 * Safe for Vitest; no DB / server-only. Kept out of the god-file body of import-parser.ts.
 */

import { createHash } from "node:crypto";

import { slugifyAccountName } from "@/lib/captain/accounts/accounts-settings-shared";
import type { TransactionType } from "@/lib/captain/core/types";
import { normalizeExternalRef } from "@/lib/captain/logbook/logbook-soft-match-shared";

export function formatDateYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Excel serial day number → local calendar date (Lotus 1900 leap-year bug).
 * Day 0 = 1899-12-30 (SheetJS / Excel epoch).
 */
function excelSerialToYmd(serial: number): string | undefined {
  if (!Number.isFinite(serial)) return undefined;
  // Whole days only for date cells; ignore time fraction for YYYY-MM-DD.
  const days = Math.floor(serial);
  if (days < 1 || days > 100_000) return undefined;
  const utc = Date.UTC(1899, 11, 30) + days * 86_400_000;
  const d = new Date(utc);
  if (Number.isNaN(d.getTime())) return undefined;
  return formatDateYmd(
    new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}

/** Parse workbook cell values (Excel serial, ISO, EU/US text) to YYYY-MM-DD. */
export function parseExcelDate(value: unknown): string | undefined {
  if (value == null || value === "") return undefined;

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return formatDateYmd(value);
  }

  if (typeof value === "number") {
    return excelSerialToYmd(value);
  }

  const text = String(value).trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const eu = text.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  if (eu) {
    const d = eu[1].padStart(2, "0");
    const m = eu[2].padStart(2, "0");
    return `${eu[3]}-${m}-${d}`;
  }

  const us = text.match(/^(\d{4})[./](\d{1,2})[./](\d{1,2})/);
  if (us) {
    const m = us[2].padStart(2, "0");
    const d = us[3].padStart(2, "0");
    return `${us[1]}-${m}-${d}`;
  }

  const d = new Date(text);
  if (!Number.isNaN(d.getTime())) return formatDateYmd(d);
  return undefined;
}

/** @deprecated Use slugifyAccountName from accounts-settings-shared */
export function slugify(name: string) {
  return slugifyAccountName(name);
}

/**
 * SHA256(date|account|symbol|type|qty|price[|externalRef]).
 * External ref is appended only when present so older hashes stay valid.
 */
export function transactionImportHash(input: {
  date: string;
  account: string;
  symbol: string;
  type: string;
  qty: number;
  price: number | undefined;
  externalRef?: string | null;
}): string {
  const payload = [
    input.date,
    input.account,
    input.symbol,
    input.type,
    String(input.qty),
    String(input.price ?? ""),
  ];
  const ref = normalizeExternalRef(input.externalRef);
  if (ref) payload.push(ref);
  return createHash("sha256").update(payload.join("|")).digest("hex");
}

/** Primary + optional legacy (pre-externalRef) hash for reimport safety. */
export function buildImportHashFields(input: {
  date: string;
  account: string;
  symbol: string;
  type: string;
  qty: number;
  price: number | undefined;
  externalRef?: string | null;
}): {
  externalRef?: string;
  importHash: string;
  importHashLegacy?: string;
} {
  const ref = normalizeExternalRef(input.externalRef);
  const importHash = transactionImportHash({ ...input, externalRef: ref });
  if (!ref) {
    return { importHash };
  }
  const importHashLegacy = transactionImportHash({
    ...input,
    externalRef: undefined,
  });
  return {
    externalRef: ref,
    importHash,
    importHashLegacy:
      importHashLegacy !== importHash ? importHashLegacy : undefined,
  };
}

export function normalizeTransactionTypeLabel(raw?: string): string {
  return (raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

/** Maps workbook type labels (EN + DE) to canonical transaction types. */
export function mapTransactionType(raw?: string): TransactionType | undefined {
  const v = normalizeTransactionTypeLabel(raw);
  if (!v) return undefined;

  const map: Record<string, TransactionType> = {
    buy: "buy",
    b: "buy",
    kauf: "buy",
    purchase: "buy",
    sell: "sell",
    s: "sell",
    verkauf: "sell",
    sale: "sell",
    dividend: "dividend",
    div: "dividend",
    dividende: "dividend",
    transfer_in: "transfer_in",
    transferin: "transfer_in",
    transfer_out: "transfer_out",
    transferout: "transfer_out",
    einzahlung: "transfer_in",
    auszahlung: "transfer_out",
    einlieferung: "transfer_in",
    auslieferung: "transfer_out",
    eingang: "transfer_in",
    ausgang: "transfer_out",
    ueberweisung_eingang: "transfer_in",
    ueberweisung_ausgang: "transfer_out",
    fee: "fee",
    gebuehr: "fee",
    spesen: "fee",
    provision: "fee",
    staking: "dividend",
    stake: "dividend",
    airdrop: "transfer_in",
    opening_balance: "opening_balance",
    anfangsbestand: "opening_balance",
    eroffnungsbestand: "opening_balance",
    anfangssaldo: "opening_balance",
    stock_split: "stock_split",
    stocksplit: "stock_split",
    aktiensplit: "stock_split",
    split: "stock_split",
    reverse_split: "stock_split",
    reversesplit: "stock_split",
  };

  const direct = map[v] ?? map[v.replace(/_/g, "")];
  if (direct) return direct;

  if (v.includes("auszahlung") || v.includes("ausgang")) return "transfer_out";
  if (v.includes("einzahlung") || v.includes("eingang")) return "transfer_in";
  if (
    v.includes("aktiensplit") ||
    (v.includes("split") && !v.includes("symbol"))
  ) {
    return "stock_split";
  }
  if (v.includes("verkauf")) return "sell";
  if (v.includes("kauf")) return "buy";
  if (v.includes("dividend")) return "dividend";
  if (v.includes("ueberweisung") && v.includes("aus")) return "transfer_out";
  if (v.includes("ueberweisung") && v.includes("ein")) return "transfer_in";

  return map[v.replace(/_/g, " ")];
}

/** Normalize spreadsheet header keys for fuzzy column pick. */
export function normalizeImportColumnKey(key: string): string {
  return key.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Pick first non-empty cell among candidate column names (case/space insensitive). */
export function pickImportRowValue(
  row: Record<string, unknown>,
  keys: readonly string[],
): unknown {
  for (const key of keys) {
    if (row[key] != null && row[key] !== "") return row[key];
  }
  const rowKeys = Object.keys(row);
  for (const key of keys) {
    const nk = normalizeImportColumnKey(key);
    const match = rowKeys.find((rk) => normalizeImportColumnKey(rk) === nk);
    if (match && row[match] != null && row[match] !== "") return row[match];
  }
  return undefined;
}

export function importCellString(value: unknown): string | undefined {
  if (value == null) return undefined;
  const s = String(value).trim();
  return s.length ? s : undefined;
}
