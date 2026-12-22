/**
 * Amazon.de “Deine Daten anfordern” → Order History.csv
 * (also Retail.OrderHistory.*). Line money is Total Amount or Total Owed.
 * Address / gift / tracking / serial / payment-method columns are dropped
 * before items exist.
 */

import { parseGermanDateInput } from "@/lib/captain/core/date-input-shared";
import { parseNumber } from "@/lib/captain/core/number-input-shared";
import { parseCsvText } from "@/lib/captain/import/parsers/generic-csv-mapper";

export const AMAZON_RECEIPT_SOURCE = "amazon_order_history";

const PII_HEADER_RE =
  /address|strasse|straße|street|zip|postal|plz|phone|telefon|gift|recipient|billing|shipping|lieferadres|rechnungsadres|tracking|carrier|serial|paymentmethod/;

const CANCELLED_RE =
  /cancel|cancelled|canceled|storniert|refund|refunded|rueckerstatt|rückerstatt/;

const DEPARTMENT_SKIP_RE =
  /^(not available|n\/a|misc\.?|taschenbuch|perfect paperback|gebundene ausgabe|paperback|hardcover|unbekannter einband|taschenbuch fuer den massenmarkt)$/;

const DEPARTMENT_CATEGORY: Record<string, string> = {
  grocery: "Groceries",
  wine: "Groceries",
  kitchen: "Home & Repairs",
  housewares: "Home & Repairs",
  "tools and home improvement": "Home & Repairs",
  "lawn and patio": "Home & Repairs",
  werkzeug: "Home & Repairs",
  "health and beauty": "Health & Medical",
  sports: "Entertainment & Sport",
  apparel: "Clothing",
  shoes: "Clothing",
  automotive: "Transport",
};

export type AmazonReceiptItem = {
  orderId: string;
  orderDate: string;
  asin: string;
  title: string;
  quantity: number;
  totalOwed: number;
  status: string;
  department: string;
  sourceHash: string;
};

export type AmazonReceiptParseResult =
  | {
      ok: true;
      items: AmazonReceiptItem[];
      droppedPiiColumns: string[];
      skippedCancelled: number;
    }
  | {
      ok: false;
      error: "not_amazon_order_history" | "empty";
    };

function normalizeHeaderKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[\s_\-/]+/g, "");
}

function normalizeDepartmentKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/&/g, "and")
    .replace(/\s+/g, " ");
}

function isPiiHeader(header: string): boolean {
  return PII_HEADER_RE.test(normalizeHeaderKey(header));
}

function lookup(
  row: Record<string, string>,
  aliases: readonly string[],
): string {
  const wanted = new Set(aliases.map(normalizeHeaderKey));
  for (const [key, value] of Object.entries(row)) {
    if (wanted.has(normalizeHeaderKey(key))) return value.trim();
  }
  return "";
}

function parseOrderDate(raw: string): string | null {
  const trimmed = raw.trim();
  const iso = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  return parseGermanDateInput(trimmed);
}

function isCancelledStatus(status: string): boolean {
  return CANCELLED_RE.test(status.trim().toLowerCase());
}

function hasLineMoneyHeader(normalizedHead: string): boolean {
  return (
    normalizedHead.includes("totalamount") ||
    normalizedHead.includes("totalowed")
  );
}

function amazonCsvHeaderMarkers(text: string): string[] {
  const n = normalizeHeaderKey(text.slice(0, 4000));
  if (n.includes("totalamount")) return ["order id", "total amount"];
  return ["order id", "total owed"];
}

/** Map Amazon Department onto an existing expense category; skip bindings. */
export function amazonReceiptCategoryFromDepartment(
  department: string | null | undefined,
): string | null {
  const key = normalizeDepartmentKey(department ?? "");
  if (!key || DEPARTMENT_SKIP_RE.test(key)) return null;
  return DEPARTMENT_CATEGORY[key] ?? null;
}

export function looksLikeAmazonOrderHistoryCsv(text: string): boolean {
  const head = text.slice(0, 4000);
  const n = normalizeHeaderKey(head);
  return (
    hasLineMoneyHeader(n) &&
    n.includes("orderid") &&
    (n.includes("asin") || n.includes("productname"))
  );
}

export function looksLikeAmazonActualsPayee(payee: string): boolean {
  return /\bamazon\b/i.test(payee) || /^amzn\b/i.test(payee.trim());
}

export function parseAmazonOrderHistoryCsv(
  text: string,
): AmazonReceiptParseResult {
  if (!looksLikeAmazonOrderHistoryCsv(text)) {
    return { ok: false, error: "not_amazon_order_history" };
  }
  let table: ReturnType<typeof parseCsvText>;
  try {
    table = parseCsvText(text, {
      headerMarkers: amazonCsvHeaderMarkers(text),
    });
  } catch {
    return { ok: false, error: "not_amazon_order_history" };
  }
  const droppedPiiColumns = table.headers.filter((header) =>
    isPiiHeader(header),
  );
  const items: AmazonReceiptItem[] = [];
  let skippedCancelled = 0;
  for (const row of table.rows) {
    const safe: Record<string, string> = {};
    for (const [key, value] of Object.entries(row)) {
      if (isPiiHeader(key)) continue;
      safe[key] = value;
    }
    const status = lookup(safe, [
      "Order Status",
      "Item Status",
      "Shipment Status",
    ]);
    if (isCancelledStatus(status)) {
      skippedCancelled += 1;
      continue;
    }
    const totalOwed = parseNumber(lookup(safe, ["Total Amount", "Total Owed"]));
    if (totalOwed == null || !Number.isFinite(totalOwed) || totalOwed <= 0) {
      continue;
    }
    const orderDate = parseOrderDate(lookup(safe, ["Order Date"]));
    if (!orderDate) continue;
    const orderId = lookup(safe, ["Order ID"]);
    const asin = lookup(safe, ["ASIN"]);
    const title = lookup(safe, ["Product Name", "Title"]);
    const quantity =
      parseNumber(lookup(safe, ["Original Quantity", "Quantity", "Qty"])) ?? 1;
    const department = lookup(safe, ["Department"]);
    items.push({
      orderId,
      orderDate,
      asin,
      title,
      quantity: quantity > 0 ? quantity : 1,
      totalOwed,
      status,
      department,
      sourceHash: [
        "amazonoh",
        orderId,
        asin,
        orderDate,
        Math.round(totalOwed * 100),
      ].join("|"),
    });
  }
  if (items.length === 0) return { ok: false, error: "empty" };
  return { ok: true, items, droppedPiiColumns, skippedCancelled };
}
