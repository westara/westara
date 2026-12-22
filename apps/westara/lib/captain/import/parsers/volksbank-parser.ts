/**
 * Volksbank depot CSV (Umsatzexport / Depotumsatzanzeige) → Captain logbook rows.
 *
 * Modern Depotumsatzanzeige rows always settle in EUR (Kurswert / Spesen /
 * Steuern / Abrechnungsbetrag “in EUR”) even when Ausführungskurs is quoted in
 * a foreign currency (e.g. CAD for TSX names). Those rows need a derived FX
 * rate so amount, fee, and tax live in the trade currency while amountEur stays
 * the bank settlement figure.
 */

import {
  parseGermanShareQuantity,
  parseNumber,
} from "@/lib/captain/import/import-parse-shared";
import type { BrokerTransactionRow } from "@/lib/captain/import/parsers/broker-workbook-shared";
import {
  type ParsedCsvTable,
  parseCsvText,
} from "@/lib/captain/import/parsers/generic-csv-mapper";
import { parseBrokerDate } from "@/lib/captain/import/parsers/parse-date-shared";

const VOLKSBANK_HEADER_MARKERS = ["wertpapierart", "wkn", "geschaeftsart"];

/** Relative mismatch threshold: qty×price vs EUR settlement figures. */
const FX_MISMATCH_TOLERANCE = 0.02;

function roundMoney(value: number, digits = 4): number {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss");
}

function pickField(row: Record<string, string>, aliases: string[]): string {
  const keys = Object.keys(row);
  const map = new Map(keys.map((key) => [normalizeHeader(key), key]));
  for (const alias of aliases) {
    const hit = map.get(normalizeHeader(alias));
    if (hit) return row[hit] ?? "";
  }
  return "";
}

function mapVolksbankType(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  if (!v || v === "-") return null;

  if (
    v.includes("verkaeu") ||
    v.includes("verkauf") ||
    v.includes("verkaufe") ||
    v === "sell"
  ) {
    return "Sell";
  }
  if (
    v.includes("kaeu") ||
    v.includes("kauf") ||
    v.includes("kaufe") ||
    v === "buy"
  ) {
    return "Buy";
  }
  if (
    v.includes("dividende") ||
    v.includes("dividend") ||
    v.includes("ertrag")
  ) {
    return "Dividend";
  }
  if (v.includes("einlieferung") || v.includes("eingang")) return "Transfer In";
  if (v.includes("auslieferung") || v.includes("ausgang")) {
    return "Transfer Out";
  }
  if (v.includes("gebühr") || v.includes("spesen") || v.includes("provision")) {
    return "Fee";
  }
  if (v.includes("storno")) return null;

  return null;
}

function resolveSymbol(isin: string, wkn: string, name: string): string {
  if (isin) return isin.toUpperCase();
  if (wkn && wkn !== "-") return wkn.toUpperCase();
  const token = name.split(/\s+/)[0];
  if (token && /^[A-Z0-9.-]{1,12}$/i.test(token)) {
    return token.toUpperCase();
  }
  return name.replace(/\s+/g, "").toUpperCase().slice(0, 12) || "UNKNOWN";
}

function parsePrice(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-") return undefined;
  return parseNumber(trimmed);
}

function parseSettlementAmount(raw: string): number | undefined {
  const amount = parseNumber(raw);
  if (amount == null) return undefined;
  return Math.abs(amount);
}

function relativeDiff(a: number, b: number): number {
  const denom = Math.max(Math.abs(a), Math.abs(b), 1);
  return Math.abs(a - b) / denom;
}

function normalizeCurrency(raw: string): string {
  const code = raw.trim().toUpperCase();
  if (!code || code === "-" || code === "—") return "EUR";
  return code.slice(0, 3);
}

/**
 * When price is in a non-EUR quote currency but Kurswert/Abrechnungsbetrag are
 * already EUR, derive FX and restate amount/fee/tax in the quote currency so
 * qty × price ≈ amount + fee + tax and amount × fx ≈ EUR settlement.
 */
export function applyVolksbankForeignCurrencySettlement(input: {
  currency: string;
  qty: number;
  price: number | undefined;
  settlementEur: number | undefined;
  grossEur: number | undefined;
  feeEur: number;
  taxEur: number;
}): {
  amount: number | undefined;
  fee: number;
  tax: number;
  fxRate: number;
  /** May rewrite to EUR when settlement is EUR and no trade notional exists. */
  currency: string;
  notes?: string;
} {
  const quoteCurrency = normalizeCurrency(input.currency);
  const qty = Math.abs(input.qty);
  const price = input.price != null ? Math.abs(input.price) : undefined;
  const notionalNative =
    price != null && qty > 0 && Number.isFinite(price) ? qty * price : 0;

  const feeEur = Math.abs(input.feeEur);
  const taxEur = Math.abs(input.taxEur);
  const settlementEur = input.settlementEur;
  const grossEur =
    input.grossEur ??
    (settlementEur != null ? settlementEur + feeEur + taxEur : undefined);

  // EUR quote, or no trade notional (dividends / price “-”): cash columns are EUR.
  if (quoteCurrency === "EUR" || notionalNative <= 0) {
    return {
      amount: settlementEur ?? input.grossEur,
      fee: feeEur,
      tax: taxEur,
      fxRate: 1,
      // Without a native notional, keep bank cash currency (EUR settlement).
      currency:
        quoteCurrency === "EUR" || grossEur != null ? "EUR" : quoteCurrency,
    };
  }

  if (grossEur == null || !Number.isFinite(grossEur) || grossEur <= 0) {
    return {
      amount: settlementEur ?? input.grossEur,
      fee: feeEur,
      tax: taxEur,
      fxRate: 1,
      currency: quoteCurrency,
    };
  }

  // Same-currency row (legacy exports may keep Kurswert in quote currency).
  if (relativeDiff(notionalNative, grossEur) <= FX_MISMATCH_TOLERANCE) {
    const amountNative =
      settlementEur != null &&
      relativeDiff(notionalNative, settlementEur + feeEur + taxEur) <=
        FX_MISMATCH_TOLERANCE
        ? settlementEur
        : notionalNative - feeEur - taxEur;
    return {
      amount: roundMoney(amountNative),
      fee: roundMoney(feeEur),
      tax: roundMoney(taxEur),
      fxRate: 1,
      currency: quoteCurrency,
    };
  }

  // grossEur is settlement-side EUR; price notional is quote currency.
  const fxRate = grossEur / notionalNative;
  if (!Number.isFinite(fxRate) || fxRate <= 0) {
    return {
      amount: settlementEur ?? grossEur,
      fee: feeEur,
      tax: taxEur,
      fxRate: 1,
      currency: "EUR",
      notes: `VB settle EUR (could not derive ${quoteCurrency} FX)`,
    };
  }

  // Store FX first, then convert cash legs so amount × fx ≈ EUR settlement.
  const fxRounded = roundMoney(fxRate, 6);
  const feeNative = feeEur / fxRounded;
  const taxNative = taxEur / fxRounded;
  const amountNative =
    settlementEur != null
      ? settlementEur / fxRounded
      : notionalNative - feeNative - taxNative;

  const notes = [
    `VB settle ${grossEur.toFixed(2)} EUR gross`,
    settlementEur != null ? `net ${settlementEur.toFixed(2)} EUR` : null,
    `FX ${quoteCurrency}→EUR ${fxRounded.toFixed(6)}`,
  ]
    .filter(Boolean)
    .join("; ");

  return {
    // 6 dp keeps amount×FX within €0.01 of bank net after FX rounding.
    amount: roundMoney(amountNative, 6),
    fee: roundMoney(feeNative, 6),
    tax: roundMoney(taxNative, 6),
    fxRate: fxRounded,
    currency: quoteCurrency,
    notes,
  };
}

function csvSample(text: string): string {
  return text
    .replace(/^\uFEFF/, "")
    .slice(0, 8000)
    .toLowerCase();
}

function hasDepotumsatzMarkers(sample: string): boolean {
  return (
    sample.includes("depotumsatzanzeige") ||
    sample.includes("depotumsaetze") ||
    sample.includes("depotumsätze") ||
    sample.includes("geschäftsart") ||
    sample.includes("geschaeftsart") ||
    sample.includes("transaktionsart_") ||
    sample.includes("ertragsart_")
  );
}

export function isVolksbankCsv(text: string): boolean {
  const sample = csvSample(text);
  const hasDepotExport =
    sample.includes("depotumsatzanzeige") ||
    sample.includes("depotumsaetze") ||
    sample.includes("depotumsätze");
  const hasWertpapierHeader =
    sample.includes("wertpapierart") && sample.includes("wkn");
  const hasGeschaeftsart =
    sample.includes("geschäftsart") ||
    sample.includes("geschaeftsart") ||
    sample.includes("transaktionsart_verkaeu") ||
    sample.includes("ertragsart_dividenden");
  const hasLegacyLayout =
    sample.includes("wertpapierbezeichnung") && hasGeschaeftsart;

  return (
    (hasDepotExport && hasWertpapierHeader) ||
    (hasWertpapierHeader && hasGeschaeftsart) ||
    hasLegacyLayout
  );
}

/**
 * VR-Bank / Volksbank **Depotbestand** (open lots snapshot).
 * Not importable as Activity — captains must export Depotumsätze instead.
 */
export function isVolksbankDepotbestandCsv(text: string): boolean {
  const sample = csvSample(text);
  if (hasDepotumsatzMarkers(sample)) return false;

  const titled = sample.includes("depotbestand");
  const holdingsLayout =
    sample.includes("wkn") &&
    (sample.includes("stück/nominal") || sample.includes("stueck/nominal")) &&
    (sample.includes("aktueller kurs") ||
      sample.includes("kurswert in eur") ||
      sample.includes("kurswert"));
  return titled && holdingsLayout;
}

/** Bank filenames look like `Depotbestand_12340042_31.08.2026.csv`. */
export function isDepotbestandFilename(name: string): boolean {
  return /depotbestand/i.test(name.trim());
}

function parseVolksbankTable(text: string): ParsedCsvTable {
  return parseCsvText(text, { headerMarkers: VOLKSBANK_HEADER_MARKERS });
}

function rowFromVolksbankRecord(
  row: Record<string, string>,
  defaultAccount: string,
): BrokerTransactionRow | null {
  const typeRaw = pickField(row, [
    "Geschäftsart",
    "Geschaeftsart",
    "Transaktionsart",
    "Art",
    "Type",
  ]);
  const mappedType = mapVolksbankType(typeRaw);
  if (!mappedType) return null;

  const dateRaw = pickField(row, [
    "Datum",
    "Buchungstag",
    "Handelstag",
    "Date",
    "Valuta",
  ]);
  const date = parseBrokerDate(dateRaw);
  if (!date) return null;

  const name = pickField(row, [
    "Name",
    "Wertpapierbezeichnung",
    "Bezeichnung",
    "Wertpapier",
    "Security",
  ]);
  const isin = pickField(row, ["ISIN", "Isin"]);
  const wkn = pickField(row, ["WKN", "Wkn", "Wertpapierkennnummer"]);
  const symbol = resolveSymbol(isin, wkn, name);

  const qty = parseGermanShareQuantity(
    pickField(row, [
      "Stück/Nominal",
      "Stueck/Nominal",
      "Stück",
      "Nominal",
      "Quantity",
      "Qty",
    ]),
  );
  const price = parsePrice(
    pickField(row, ["Ausführungskurs", "Ausfuehrungskurs", "Kurs", "Price"]),
  );
  const settlement = parseSettlementAmount(
    pickField(row, ["Abrechnungsbetrag", "Abrechnungsbetrag in EUR"]),
  );
  const gross = parseSettlementAmount(
    pickField(row, [
      "Kurswert inkl. Stückzinsen in EUR",
      "Kurswert inkl. Stueckzinsen in EUR",
      "Kurswert",
      "Betrag",
      "Amount",
      "Wert",
    ]),
  );
  const feeEur =
    parseNumber(
      pickField(row, [
        "Spesen in EUR",
        "Spesen",
        "Gebühren",
        "Gebuehren",
        "Fee",
        "Provision",
      ]),
    ) ?? 0;
  const taxEur =
    parseNumber(
      pickField(row, [
        "Steuern in EUR",
        "Steuern",
        "Quellensteuer",
        "Kapitalertragsteuer",
        "Tax",
      ]),
    ) ?? 0;

  const currency = normalizeCurrency(
    pickField(row, ["Währung", "Waehrung", "Currency"]) || "EUR",
  );
  const settled = applyVolksbankForeignCurrencySettlement({
    currency,
    qty: qty ?? 0,
    price,
    settlementEur: settlement,
    grossEur: gross,
    feeEur,
    taxEur,
  });

  // Depot export order id — used for reimport dedupe (external_ref). Dividends use "-".
  const orderRefRaw = pickField(row, [
    "Auftrags-Nr.",
    "Auftrags-Nr",
    "Auftrags Nr.",
    "Auftragsnummer",
    "Order ID",
    "OrderID",
    "Ordernummer",
  ]);
  const orderRef = orderRefRaw.replace(/^-+\s*$/, "").trim();

  return {
    Date: date,
    Account: defaultAccount,
    Symbol: symbol,
    Name: name || symbol,
    Type: mappedType,
    Qty: qty ?? 0,
    Price: price,
    Amount: settled.amount,
    Fee: settled.fee,
    Tax: settled.tax,
    Currency: settled.currency,
    ...(settled.fxRate !== 1 ? { "FX Rate": settled.fxRate } : {}),
    Exchange: pickField(row, ["Börse", "Boerse", "Exchange"]) || undefined,
    ISIN: isin || undefined,
    WKN: wkn || undefined,
    ...(orderRef ? { "External Ref": orderRef } : {}),
    ...(settled.notes ? { Notes: settled.notes } : {}),
  };
}

export function parseVolksbankCsv(
  text: string,
  defaultAccount = "Volksbank Depot",
): BrokerTransactionRow[] {
  const { rows } = parseVolksbankTable(text);
  const out: BrokerTransactionRow[] = [];

  for (const row of rows) {
    const parsed = rowFromVolksbankRecord(row, defaultAccount);
    if (parsed) out.push(parsed);
  }

  if (out.length === 0) {
    throw new Error("No importable rows found in Volksbank CSV");
  }

  return out;
}

export const VOLKSBANK_CSV_TEMPLATE = [
  "Bankname;VR Bank",
  "Depotumsatzanzeige",
  "Wertpapierart; Name; WKN; Geschäftsart; Datum; Auftrags-Nr.; Stück/Nominal; Ausführungskurs; Währung; Stückzinsen in EUR; Kurswert inkl. Stückzinsen in EUR; Spesen in EUR; Steuern in EUR; Abrechnungsbetrag;",
  "Aktien;Apple Inc;865985;TRANSAKTIONSART_KAEUFE;15.01.2026;123;10;150,00;EUR;0,00;1500,00;1,00;0,00;1499,00;",
  "Aktien;Apple Inc;865985;ERTRAGSART_DIVIDENDEN;20.02.2026;-;10;-;EUR;0,00;25,00;0,00;3,75;21,25;",
].join("\n");
