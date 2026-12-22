/**
 * Map WealthAPI bookings onto BrokerTransactionRow + wealthapi: identity.
 */

import { suggestCaptainTicker } from "@/lib/captain/import/import-symbol-resolve-shared";
import type { BrokerTransactionRow } from "@/lib/captain/import/parsers/broker-workbook-shared";

export const WEALTHAPI_INGEST_TYPES = [
  "buy",
  "sell",
  "dividend",
  "fees",
] as const;

export type WealthapiIngestType = (typeof WEALTHAPI_INGEST_TYPES)[number];

export type WealthapiBookingLike = {
  id?: number | string | null;
  externalId?: string | null;
  type?: string | null;
  bankBookingDate?: string | null;
  valueDate?: string | null;
  numberOfLots?: number | null;
  securityPrice?: number | null;
  amount?: number | null;
  commission?: number | null;
  taxAmount?: number | null;
  currency?: string | null;
  dataConsistencyStatus?: string | null;
  investment?: {
    isin?: string | null;
    wkn?: string | null;
    tickerSymbol?: string | null;
    name?: string | null;
  } | null;
};

const SKIP_CONSISTENCY = new Set([
  "BOOKING_WITH_NOL_ESTIMATED",
  "NEGATIVE_NOL_DELTA_RESOLUTION",
  "DELTA_RESOLUTION",
]);

export function isWealthapiImportExternalRef(value: string): boolean {
  return /^wealthapi:[^:]+:/.test(value.trim());
}

export function wealthapiImportIdentity(input: {
  slug: string;
  externalId?: string | null;
  bookingId?: string | number | null;
}): string | null {
  const slug = input.slug.trim();
  if (!slug) return null;
  const external = input.externalId?.trim();
  if (external) return `wealthapi:${slug}:${external}`;
  if (input.bookingId == null || input.bookingId === "") return null;
  return `wealthapi:${slug}:id:${String(input.bookingId)}`;
}

export function wealthapiBookingDate(row: WealthapiBookingLike): string | null {
  const raw = row.bankBookingDate ?? row.valueDate;
  if (!raw) return null;
  const iso = String(raw).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : null;
}

export function wealthapiLogbookType(
  type: string | null | undefined,
): "buy" | "sell" | "dividend" | "fee" | null {
  const t = (type ?? "").trim().toLowerCase();
  if (t === "buy") return "buy";
  if (t === "sell") return "sell";
  if (t === "dividend" || t === "retained_dividend") return "dividend";
  if (t === "fees") return "fee";
  return null;
}

export function mapWealthapiBooking(input: {
  slug: string;
  row: WealthapiBookingLike;
}): { row: BrokerTransactionRow } | { skip: "unmapped" } {
  const type = wealthapiLogbookType(input.row.type);
  if (!type) return { skip: "unmapped" };
  const consistency = (input.row.dataConsistencyStatus ?? "").trim();
  if (SKIP_CONSISTENCY.has(consistency)) return { skip: "unmapped" };
  const date = wealthapiBookingDate(input.row);
  const ref = wealthapiImportIdentity({
    slug: input.slug,
    externalId: input.row.externalId,
    bookingId: input.row.id,
  });
  if (!date || !ref) return { skip: "unmapped" };
  const inv = input.row.investment ?? {};
  const ticker = suggestCaptainTicker({
    symbol: inv.tickerSymbol,
    isin: inv.isin,
    wkn: inv.wkn,
    name: inv.name,
  });
  if (!ticker) return { skip: "unmapped" };
  const qty = Math.abs(Number(input.row.numberOfLots ?? 0));
  const price = Math.abs(Number(input.row.securityPrice ?? 0));
  const fee = Math.abs(Number(input.row.commission ?? 0));
  const tax = Math.abs(Number(input.row.taxAmount ?? 0));
  const amount = Math.abs(Number(input.row.amount ?? qty * price));
  const currency = (input.row.currency ?? "EUR").toUpperCase().slice(0, 3);
  return {
    row: {
      Date: date,
      Account: "",
      Symbol: ticker,
      Name: inv.name ?? undefined,
      Type: type,
      Qty: qty,
      Price: price,
      Amount: amount,
      Fee: fee,
      Tax: tax,
      Currency: currency || "EUR",
      ISIN: inv.isin ?? undefined,
      WKN: inv.wkn ?? undefined,
      "External Ref": ref,
    },
  };
}
