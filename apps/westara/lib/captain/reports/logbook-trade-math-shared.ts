import {
  formatNumberForGermanInput,
  parseGermanMoneyInput,
  parseGermanNumberInput,
  parseGermanPriceInput,
  parseSignedGermanMoneyInput,
} from "@/lib/captain/core/number-input-shared";

export type LogbookTradeMathDriver = "quantity" | "price" | "amount";

function parseTradeQuantity(value: string): number | null {
  return parseGermanNumberInput(value);
}

function parseTradePrice(value: string): number | null {
  return parseGermanPriceInput(value);
}

function parseTradeAmount(value: string): number | null {
  return parseGermanMoneyInput(value);
}

export type LogbookTradeMathFields = {
  quantity: string;
  price: string;
  amountEur: string;
};

/** Format auto-derived trade math for string inputs. */
export function formatDerivedTradeNumber(
  value: number,
  field: LogbookTradeMathDriver,
): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  const maxFractionDigits = field === "amount" ? 2 : field === "price" ? 6 : 8;
  return formatNumberForGermanInput(value, {
    maxFractionDigits,
    minFractionDigits: field === "amount" ? 2 : 0,
    trimTrailingZeros: field !== "amount",
    grouping: false,
  });
}

/**
 * True when qty × price already matches amount (half-cent). Tabbing between
 * Kurs and Betrag must not rewrite a 3-decimal penny price into thousands.
 */
export function logbookTradeMathLegsAgree(
  qty: number | null,
  price: number | null,
  amount: number | null,
): boolean {
  if (qty == null || price == null || amount == null) return false;
  if (!(qty > 0 && price > 0 && amount > 0)) return false;
  const product = qty * price;
  const absDiff = Math.abs(product - amount);
  if (absDiff <= 0.005) return true;
  const scale = Math.max(Math.abs(product), Math.abs(amount), 1);
  return absDiff / scale < 1e-8;
}

/**
 * Keep quantity × price ≈ amount in sync using the field the user last edited.
 * Standard brokerage pattern: two known values derive the third.
 */
export function applyLogbookTradeMath(
  prev: LogbookTradeMathFields,
  driver: LogbookTradeMathDriver,
  patch: Partial<LogbookTradeMathFields>,
): LogbookTradeMathFields {
  const next = { ...prev, ...patch };
  const qty = parseTradeQuantity(next.quantity);
  const price = parseTradePrice(next.price);
  const amount = parseTradeAmount(next.amountEur);

  if (logbookTradeMathLegsAgree(qty, price, amount)) {
    return next;
  }

  const driverValue =
    driver === "quantity" ? qty : driver === "price" ? price : amount;

  if (driverValue == null || driverValue <= 0) {
    return next;
  }

  if (driver === "quantity" && qty != null && qty > 0) {
    if (price != null && price > 0) {
      return {
        ...next,
        amountEur: formatDerivedTradeNumber(qty * price, "amount"),
      };
    }
    if (amount != null && amount > 0) {
      return {
        ...next,
        price: formatDerivedTradeNumber(amount / qty, "price"),
      };
    }
  }

  if (driver === "price" && price != null && price > 0) {
    if (qty != null && qty > 0) {
      return {
        ...next,
        amountEur: formatDerivedTradeNumber(qty * price, "amount"),
      };
    }
    if (amount != null && amount > 0) {
      return {
        ...next,
        quantity: formatDerivedTradeNumber(amount / price, "quantity"),
      };
    }
  }

  if (driver === "amount" && amount != null && amount > 0) {
    if (qty != null && qty > 0) {
      return {
        ...next,
        price: formatDerivedTradeNumber(amount / qty, "price"),
      };
    }
    if (price != null && price > 0) {
      return {
        ...next,
        quantity: formatDerivedTradeNumber(amount / price, "quantity"),
      };
    }
  }

  return next;
}

export type LogbookSellNetFields = LogbookTradeMathFields & {
  fee: string;
  tax: string;
};

export type LogbookSellNetErrorCode =
  | "invalidNetProceeds"
  | "netProceedsTooLow";

export type LogbookSellNetResult =
  | { ok: true; fields: LogbookTradeMathFields }
  | { ok: false; code: LogbookSellNetErrorCode };

function moneyCents(value: string): number {
  const parsed = parseSignedGermanMoneyInput(value);
  return parsed == null || !Number.isFinite(parsed)
    ? 0
    : Math.round(parsed * 100);
}

/** Sell net proceeds shown on the form: amount - fee - tax, to the cent. */
export function deriveLogbookSellNetProceeds(
  fields: LogbookSellNetFields,
): string {
  const amount = parseTradeAmount(fields.amountEur);
  if (amount == null || !Number.isFinite(amount) || amount <= 0) return "";
  const netCents =
    Math.round(amount * 100) - moneyCents(fields.fee) - moneyCents(fields.tax);
  return formatNumberForGermanInput(netCents / 100, {
    maxFractionDigits: 2,
    minFractionDigits: 2,
    grouping: false,
  });
}

/**
 * Sell net proceeds from the broker statement (trade currency, same as
 * amount/fee/tax): amount = net + fee + tax in whole cents, then the unit
 * price is amount / quantity with up to 6 decimals. Blank net changes nothing.
 */
export function applyLogbookSellNetProceeds(
  fields: LogbookSellNetFields,
  netInput: string,
): LogbookSellNetResult {
  const current: LogbookTradeMathFields = {
    quantity: fields.quantity,
    price: fields.price,
    amountEur: fields.amountEur,
  };
  if (!netInput.trim()) return { ok: true, fields: current };

  const net = parseTradeAmount(netInput);
  if (net == null || !Number.isFinite(net) || net < 0) {
    return { ok: false, code: "invalidNetProceeds" };
  }
  const amountCents =
    Math.round(net * 100) + moneyCents(fields.fee) + moneyCents(fields.tax);
  if (amountCents <= 0) return { ok: false, code: "netProceedsTooLow" };

  const amount = amountCents / 100;
  const next = {
    ...current,
    amountEur: formatDerivedTradeNumber(amount, "amount"),
  };
  const qty = parseTradeQuantity(fields.quantity);
  if (qty != null && qty > 0) {
    return {
      ok: true,
      fields: {
        ...next,
        price: formatDerivedTradeNumber(amount / qty, "price"),
      },
    };
  }
  const price = parseTradePrice(fields.price);
  if (price != null && price > 0) {
    return {
      ok: true,
      fields: {
        ...next,
        quantity: formatDerivedTradeNumber(amount / price, "quantity"),
      },
    };
  }
  return { ok: true, fields: next };
}
