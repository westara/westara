/**
 * Robinhood CSV → Captain logbook rows.
 *
 * Three tolerant layouts, no network calls:
 *   us     Account activity (Activity Date + Trans Code). High confidence.
 *   crypto US crypto / order export. Column names are unverified.
 *   eu     Europe transaction export. Column names are unverified.
 *
 * USD rows omit FX Rate so historical FX resolves later. EUR rows omit it
 * too (portfolio base). Options, SXCH, and CONV stay skipped.
 * Identity: robinhood:{book}:{account}:{date}:{code}:{symbol}:{qty}:{minor}
 */

import type { BrokerTransactionRow } from "@/lib/captain/import/parsers/broker-workbook-shared";
import {
  activityMarkers,
  CASH,
  cleanSymbol,
  countEmptyDataLines,
  cryptoMarkers,
  type Draft,
  detectRobinhoodFormat,
  euFileHasQuantityColumn,
  euMarkers,
  foldToken,
  isEuLine,
  isFiat,
  isKnownCoin,
  isUsActivityLine,
  isUsCryptoLine,
  parseAccountingNumber,
  parseRobinhoodDate,
  pickField,
  pushDraft,
  qtyToken,
  type RobinhoodFormat,
  readTable,
  splitFactor,
  splitShareCounts,
  stampRefs,
  usAccountName,
} from "@/lib/captain/import/parsers/robinhood-csv-shared";
import {
  emptyRobinhoodSkipCounts,
  type RobinhoodSkipCounts,
  totalRobinhoodSkipped,
} from "@/lib/captain/import/parsers/robinhood-identity-shared";

export { isRobinhoodCsv } from "@/lib/captain/import/parsers/robinhood-csv-shared";
export type {
  RobinhoodBook,
  RobinhoodSkipCounts,
  RobinhoodSkipReason,
} from "@/lib/captain/import/parsers/robinhood-identity-shared";
export {
  emptyRobinhoodSkipCounts,
  isRobinhoodImportExternalRef,
  ROBINHOOD_EXTERNAL_REF_PREFIX,
  robinhoodImportIdentity,
  totalRobinhoodSkipped,
} from "@/lib/captain/import/parsers/robinhood-identity-shared";
export type { RobinhoodFormat };
export { detectRobinhoodFormat };

/** Europe file has Amount/Betrag and no quantity column. Do not guess. */
export const ROBINHOOD_EU_QUANTITY_ERROR =
  "Robinhood Europe CSV needs a quantity column";

export const ROBINHOOD_NO_ROWS_ERROR = "No importable Robinhood rows found";

function isTradeSide(value: string): boolean {
  return (
    value === "buy" ||
    value.startsWith("buy ") ||
    value === "sell" ||
    value.startsWith("sell ")
  );
}

/**
 * null means a non-fill status (canceled, rejected, pending, …).
 * Only Filled, an empty status, or a side written as buy/sell is executable.
 */
function cryptoSide(record: Record<string, string>): string | null {
  const action = foldToken(pickField(record, ["side", "action"]));
  const type = foldToken(pickField(record, ["type", "order type"]));
  if (isTradeSide(action)) return action;
  if (action && action !== "filled") return null;
  return type || action;
}

export type RobinhoodParseResult = {
  rows: BrokerTransactionRow[];
  skipped: RobinhoodSkipCounts;
  format: RobinhoodFormat;
};

function parseUsActivity(
  text: string,
  defaultAccount: string,
): RobinhoodParseResult {
  const skipped = emptyRobinhoodSkipCounts();
  skipped.empty = countEmptyDataLines(text, isUsActivityLine);
  const table = readTable(text, activityMarkers());
  const drafts: Draft[] = [];

  for (const record of table.rows) {
    const code = foldToken(
      pickField(record, ["trans code", "transaction code"]),
    );
    if (!code) {
      skipped.unmapped += 1;
      continue;
    }
    const date = parseRobinhoodDate(
      pickField(record, ["activity date", "date"]),
    );
    const instrument = cleanSymbol(pickField(record, ["instrument", "symbol"]));
    const description = pickField(record, ["description", "details"]);
    const account = usAccountName(
      defaultAccount,
      pickField(record, ["account type"]),
    );
    const qtyRaw = parseAccountingNumber(
      pickField(record, ["quantity", "qty"]),
    );
    const priceRaw = parseAccountingNumber(pickField(record, ["price"]));
    const signed = parseAccountingNumber(pickField(record, ["amount"]));
    const qty = qtyRaw == null ? 0 : Math.abs(qtyRaw);
    const price = priceRaw == null ? null : Math.abs(priceRaw);
    const name =
      description && description.toUpperCase() !== instrument
        ? description
        : undefined;

    if (!date) {
      skipped.unmapped += 1;
      continue;
    }

    if (code === "buy" || code === "sell") {
      if (!instrument) {
        skipped.unmapped += 1;
        continue;
      }
      const amount =
        price != null && qty > 0
          ? qty * price
          : signed == null
            ? 0
            : Math.abs(signed);
      pushDraft(drafts, {
        book: "us",
        account,
        date,
        code,
        symbol: instrument,
        qty,
        amount,
        type: code === "buy" ? "Buy" : "Sell",
        price: price ?? undefined,
        currency: "USD",
        assetType: "Stock",
        name,
      });
      continue;
    }

    if (code === "cdiv" || code === "mdiv" || code === "slip") {
      if (signed == null || signed === 0) {
        skipped.unmapped += 1;
        continue;
      }
      const symbol = instrument || CASH;
      pushDraft(drafts, {
        book: "us",
        account,
        date,
        code,
        symbol,
        qty: 0,
        amount: Math.abs(signed),
        type: "Dividend",
        currency: "USD",
        assetType: symbol === CASH ? undefined : "Stock",
        name,
      });
      continue;
    }

    if (code === "int" || code === "gdbp") {
      if (signed == null || signed === 0) {
        skipped.unmapped += 1;
        continue;
      }
      pushDraft(drafts, {
        book: "us",
        account,
        date,
        code,
        symbol: CASH,
        qty: 0,
        amount: Math.abs(signed),
        type: "Dividend",
        currency: "USD",
        name,
      });
      continue;
    }

    if (code === "gold" || code === "mint") {
      if (signed == null || signed === 0) {
        skipped.unmapped += 1;
        continue;
      }
      pushDraft(drafts, {
        book: "us",
        account,
        date,
        code,
        symbol: CASH,
        qty: 0,
        amount: Math.abs(signed),
        type: "Fee",
        currency: "USD",
        name,
      });
      continue;
    }

    if (code === "ach" || code === "rtp") {
      if (signed == null || signed === 0) {
        skipped.unmapped += 1;
        continue;
      }
      pushDraft(drafts, {
        book: "us",
        account,
        date,
        code,
        symbol: CASH,
        qty: 0,
        amount: Math.abs(signed),
        type: signed >= 0 ? "Transfer In" : "Transfer Out",
        currency: "USD",
        name,
      });
      continue;
    }

    if (code === "acati" || code === "acato") {
      const incoming = code === "acati";
      if (instrument && qty > 0) {
        pushDraft(drafts, {
          book: "us",
          account,
          date,
          code,
          symbol: instrument,
          qty,
          amount: 0,
          type: incoming ? "Transfer In" : "Transfer Out",
          currency: "USD",
          assetType: "Stock",
          name,
        });
        continue;
      }
      if (signed == null || signed === 0) {
        skipped.unmapped += 1;
        continue;
      }
      pushDraft(drafts, {
        book: "us",
        account,
        date,
        code,
        symbol: CASH,
        qty: 0,
        amount: Math.abs(signed),
        type: incoming ? "Transfer In" : "Transfer Out",
        currency: "USD",
        name,
      });
      continue;
    }

    if (code === "mrgs") {
      if (instrument && qty > 0) {
        pushDraft(drafts, {
          book: "us",
          account,
          date,
          code,
          symbol: instrument,
          qty,
          amount: 0,
          type: "Transfer In",
          currency: "USD",
          assetType: "Stock",
          name,
          notes: "MRGS",
        });
        continue;
      }
      if (signed == null || signed === 0) {
        skipped.unmapped += 1;
        continue;
      }
      pushDraft(drafts, {
        book: "us",
        account,
        date,
        code,
        symbol: CASH,
        qty: 0,
        amount: Math.abs(signed),
        type: signed >= 0 ? "Transfer In" : "Transfer Out",
        currency: "USD",
        notes: "MRGS",
      });
      continue;
    }

    if (code === "spl") {
      const factor = splitFactor(description);
      const counts = factor == null ? null : splitShareCounts(qty, factor);
      if (!instrument || !counts) {
        skipped.unmapped += 1;
        continue;
      }
      pushDraft(drafts, {
        book: "us",
        account,
        date,
        code,
        symbol: instrument,
        qty: counts.to,
        amount: 0,
        type: "Stock Split",
        currency: "USD",
        assetType: "Stock",
        name,
        notes: `stock_split:${counts.from}:${counts.to}`,
      });
      continue;
    }

    skipped.unknown += 1;
  }

  if (drafts.length === 0) {
    throw new Error(ROBINHOOD_NO_ROWS_ERROR);
  }
  return { rows: stampRefs(drafts), skipped, format: "us_activity" };
}

function cryptoBookRequested(
  text: string,
  filename: string | undefined,
  symbols: string[],
): boolean {
  if ((filename ?? "").toLowerCase().includes("crypto")) return true;
  if (text.toLowerCase().includes("crypto")) return true;
  const named = symbols.map(cleanSymbol).filter((symbol) => symbol.length > 0);
  return named.length > 0 && named.every((symbol) => isKnownCoin(symbol));
}

function parseUsCrypto(
  text: string,
  defaultAccount: string,
  filename?: string,
): RobinhoodParseResult {
  const skipped = emptyRobinhoodSkipCounts();
  skipped.empty = countEmptyDataLines(text, isUsCryptoLine);
  const table = readTable(text, cryptoMarkers(text));
  const symbols = table.rows.map((record) =>
    pickField(record, ["symbol", "instrument", "asset"]),
  );
  const cryptoBook = cryptoBookRequested(text, filename, symbols);
  const account = cryptoBook ? "Robinhood Crypto" : defaultAccount;
  const drafts: Draft[] = [];

  for (const record of table.rows) {
    const side = cryptoSide(record);
    if (side == null) {
      skipped.unknown += 1;
      continue;
    }
    const symbol = cleanSymbol(
      pickField(record, ["symbol", "instrument", "asset"]),
    );
    const date = parseRobinhoodDate(
      pickField(record, ["date", "activity date", "transaction date"]),
    );
    const qtyRaw = parseAccountingNumber(
      pickField(record, ["quantity", "qty"]),
    );
    const priceRaw = parseAccountingNumber(
      pickField(record, ["average price", "price"]),
    );
    const feeRaw = parseAccountingNumber(pickField(record, ["fees", "fee"]));
    if (!date || !symbol || qtyRaw == null) {
      skipped.unmapped += 1;
      continue;
    }
    const buy = side === "buy" || side.startsWith("buy ");
    const sell = side === "sell" || side.startsWith("sell ");
    if (!buy && !sell) {
      skipped.unknown += 1;
      continue;
    }
    if (priceRaw == null || priceRaw === 0) {
      skipped.unmapped += 1;
      continue;
    }
    const qty = Math.abs(qtyRaw);
    const price = Math.abs(priceRaw);
    const amount = qty * price;
    const coin = isKnownCoin(symbol);
    pushDraft(drafts, {
      book: "crypto",
      account,
      date,
      code: buy ? "buy" : "sell",
      symbol,
      qty,
      amount,
      type: buy ? "Buy" : "Sell",
      price,
      fee: feeRaw == null ? undefined : Math.abs(feeRaw),
      currency: "USD",
      assetType: coin || cryptoBook ? "Crypto" : "Stock",
    });
  }

  if (drafts.length === 0) {
    throw new Error(ROBINHOOD_NO_ROWS_ERROR);
  }
  return { rows: stampRefs(drafts), skipped, format: "us_crypto" };
}

type EuKind =
  | "buy"
  | "sell"
  | "in"
  | "out"
  | "stake"
  | "dividend"
  | "fee"
  | "unknown";

function euKind(typeRaw: string): EuKind {
  const folded = foldToken(typeRaw);
  if (!folded) return "unknown";
  if (/\b(buy|kauf|achat|compra|acquisto|koop|aankoop)\b/.test(folded)) {
    return "buy";
  }
  if (/\b(sell|verkauf|vente|venta|vendita|verkoop)\b/.test(folded)) {
    return "sell";
  }
  if (
    folded.includes("staking") ||
    folded === "reward" ||
    folded === "rewards"
  ) {
    return "stake";
  }
  if (
    folded.includes("dividend") ||
    folded.includes("interest") ||
    folded.includes("zins")
  ) {
    return "dividend";
  }
  if (folded.includes("fee") || folded.includes("gebuehr")) return "fee";
  if (
    folded.includes("out") ||
    folded.includes("withdraw") ||
    folded.includes("auszahlung") ||
    folded.includes("retrait") ||
    folded.includes("retiro") ||
    folded.includes("prelievo")
  ) {
    return "out";
  }
  if (
    folded.includes("transfer") ||
    folded.includes("deposit") ||
    folded.includes("ubertrag") ||
    folded.includes("einzahlung") ||
    folded.includes("deposito") ||
    folded.includes("storting")
  ) {
    return "in";
  }
  return "unknown";
}

function parseEu(text: string): RobinhoodParseResult {
  // Amount can be cash or coin size. Until a real Europe export is confirmed,
  // a file with no quantity/Menge column is refused instead of guessed.
  if (!euFileHasQuantityColumn(text)) {
    throw new Error(ROBINHOOD_EU_QUANTITY_ERROR);
  }
  const skipped = emptyRobinhoodSkipCounts();
  skipped.empty = countEmptyDataLines(text, isEuLine);
  const table = readTable(text, euMarkers(text));
  const drafts: Draft[] = [];
  const account = "Robinhood Europe";

  for (const record of table.rows) {
    const kind = euKind(
      pickField(record, ["type", "transaction type", "typ", "art", "side"]),
    );
    if (kind === "unknown") {
      skipped.unknown += 1;
      continue;
    }
    const date = parseRobinhoodDate(
      pickField(record, ["transaction date", "date", "datum", "fecha", "data"]),
      true,
    );
    let symbol = cleanSymbol(
      pickField(record, ["asset", "symbol", "coin", "instrument"]),
    );
    const fiatRaw = cleanSymbol(
      pickField(record, ["fiat currency", "currency", "waehrung"]),
    );
    if (fiatRaw && !isFiat(fiatRaw)) {
      skipped.unmapped += 1;
      continue;
    }
    const currency = fiatRaw || "EUR";
    const feeCcy = cleanSymbol(
      pickField(record, ["fee currency", "gebuehrwaehrung"]),
    );
    const feeRaw = parseAccountingNumber(
      pickField(record, ["fee", "fees", "gebuehr"]),
    );
    const qtyColumn = parseAccountingNumber(
      pickField(record, ["quantity", "qty", "units", "menge"]),
    );
    const amountColumn = parseAccountingNumber(
      pickField(record, ["amount", "betrag", "value"]),
    );
    const priceRaw = parseAccountingNumber(
      pickField(record, ["price", "preis", "kurs"]),
    );
    if (!date || !symbol) {
      skipped.unmapped += 1;
      continue;
    }
    if (!isKnownCoin(symbol) && !isFiat(symbol)) {
      skipped.unmapped += 1;
      continue;
    }

    let qty = 0;
    let cash: number | null = null;
    const price = priceRaw == null ? null : Math.abs(priceRaw);
    if (isFiat(symbol)) {
      symbol = CASH;
      cash = amountColumn == null ? null : Math.abs(amountColumn);
    } else if (qtyColumn != null) {
      qty = Math.abs(qtyColumn);
      cash =
        price != null && qty > 0
          ? qty * price
          : amountColumn == null
            ? null
            : Math.abs(amountColumn);
    }

    let fee: number | undefined;
    let notes: string | undefined;
    if (feeRaw != null && feeRaw !== 0) {
      const feeIsFiat = !feeCcy || isFiat(feeCcy);
      if (feeIsFiat) {
        fee = Math.abs(feeRaw);
      } else {
        notes = `Fee ${qtyToken(Math.abs(feeRaw))} ${feeCcy} left in the coin`;
      }
    }

    if (kind === "buy" || kind === "sell") {
      if (symbol === CASH || qty <= 0 || priceRaw === 0) {
        skipped.unmapped += 1;
        continue;
      }
      pushDraft(drafts, {
        book: "eu",
        account,
        date,
        code: kind,
        symbol,
        qty,
        amount: cash ?? 0,
        type: kind === "buy" ? "Buy" : "Sell",
        price: price ?? undefined,
        fee,
        currency,
        assetType: "Crypto",
        notes,
      });
      continue;
    }

    if (kind === "stake") {
      if (symbol === CASH) {
        skipped.unmapped += 1;
        continue;
      }
      if (cash != null && cash > 0 && price != null) {
        pushDraft(drafts, {
          book: "eu",
          account,
          date,
          code: "staking",
          symbol,
          qty: 0,
          amount: cash,
          type: "Dividend",
          currency,
          assetType: "Crypto",
          notes,
        });
        continue;
      }
      if (qty <= 0) {
        skipped.unmapped += 1;
        continue;
      }
      pushDraft(drafts, {
        book: "eu",
        account,
        date,
        code: "staking",
        symbol,
        qty,
        amount: 0,
        type: "Transfer In",
        currency,
        assetType: "Crypto",
        notes: notes ? `staking; ${notes}` : "staking",
      });
      continue;
    }

    if (kind === "dividend") {
      const amount = cash ?? 0;
      if (amount <= 0) {
        skipped.unmapped += 1;
        continue;
      }
      pushDraft(drafts, {
        book: "eu",
        account,
        date,
        code: "dividend",
        symbol: symbol === CASH ? CASH : symbol,
        qty: 0,
        amount,
        type: "Dividend",
        currency,
        assetType: symbol === CASH ? undefined : "Crypto",
        notes,
      });
      continue;
    }

    if (kind === "fee") {
      const amount = fee ?? cash ?? 0;
      if (amount <= 0) {
        skipped.unmapped += 1;
        continue;
      }
      pushDraft(drafts, {
        book: "eu",
        account,
        date,
        code: "fee",
        symbol: CASH,
        qty: 0,
        amount,
        type: "Fee",
        currency,
        notes,
      });
      continue;
    }

    const incoming = kind === "in";
    if (symbol !== CASH && qty > 0) {
      pushDraft(drafts, {
        book: "eu",
        account,
        date,
        code: incoming ? "transfer-in" : "transfer-out",
        symbol,
        qty,
        amount: 0,
        type: incoming ? "Transfer In" : "Transfer Out",
        currency,
        assetType: "Crypto",
        notes,
      });
      continue;
    }
    const amount = cash ?? 0;
    if (amount <= 0) {
      skipped.unmapped += 1;
      continue;
    }
    pushDraft(drafts, {
      book: "eu",
      account,
      date,
      code: incoming ? "transfer-in" : "transfer-out",
      symbol: CASH,
      qty: 0,
      amount,
      type: incoming ? "Transfer In" : "Transfer Out",
      currency,
      notes,
    });
  }

  if (drafts.length === 0) {
    throw new Error(ROBINHOOD_NO_ROWS_ERROR);
  }
  return { rows: stampRefs(drafts), skipped, format: "eu" };
}

export function parseRobinhoodCsvWithMeta(
  text: string,
  defaultAccount = "Robinhood",
  options?: { filename?: string },
): RobinhoodParseResult {
  const format = detectRobinhoodFormat(text, options?.filename);
  if (format === "us_activity") return parseUsActivity(text, defaultAccount);
  if (format === "us_crypto") {
    return parseUsCrypto(text, defaultAccount, options?.filename);
  }
  if (format === "eu") return parseEu(text);
  throw new Error("No importable Robinhood rows found");
}

export function formatRobinhoodParseMessage(
  result: RobinhoodParseResult,
): string {
  const skipped = totalRobinhoodSkipped(result.skipped);
  if (skipped <= 0) {
    return `Robinhood CSV — ${result.rows.length} transactions mapped`;
  }
  return `Robinhood CSV — ${result.rows.length} transactions mapped, ${skipped} rows skipped`;
}

export const ROBINHOOD_CSV_TEMPLATE = [
  "Activity Date,Process Date,Settle Date,Instrument,Description,Trans Code,Quantity,Price,Amount",
  "03/02/2026,03/02/2026,03/04/2026,FAKEO,FAKEO market buy,Buy,10,30.00,($300.00)",
  "04/15/2026,04/15/2026,04/15/2026,FAKEO,FAKEO cash dividend,CDIV,,,2.10",
].join("\n");
