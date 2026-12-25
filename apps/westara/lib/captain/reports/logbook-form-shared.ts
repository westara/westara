import { cashLedgerNeedsBaseAmountField } from "@/lib/captain/accounts/account-currency-shared";
import {
  defaultTransactionTypeForAccountType,
  isBtcExchangeAccountType,
  isBtcWalletAccountType,
  isFiatLedgerAccountType,
  isLedgerLogbookAccountType,
  ledgerCurrencyForAccountType,
  ledgerSymbolForAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import {
  formatNumberForGermanInput,
  parseGermanNumberInput,
  parseGermanPriceInput,
  parseSignedGermanMoneyInput,
} from "@/lib/captain/core/number-input-shared";
import type { TransactionType } from "@/lib/captain/core/types";
import {
  DEFAULT_PORTFOLIO_BASE,
  SUPPORTED_CURRENCIES,
} from "@/lib/captain/fx/fx-shared";
import {
  formatStockSplitNotes,
  parseStockSplitNotes,
} from "@/lib/captain/ledger/stock-split-shared";
import {
  defaultSymbolForAccountType,
  isLogbookCashSymbol,
} from "@/lib/captain/pricing/instrument-identity-shared";
import {
  btcOpeningBasePriceFromRow,
  isBtcExchangeOpeningBalanceForm,
  normalizeBtcExchangeOpeningSubmitValues,
} from "@/lib/captain/reports/logbook-btc-opening-shared";
import {
  type LogbookRow,
  logbookRowFeeTaxValue,
} from "@/lib/captain/reports/logbook-row-shared";
import { normalizeTransactionAmountEur } from "@/lib/captain/reports/transaction-amount-shared";
import {
  normalizeTransactionQuantity,
  openingBalanceKeepsSign,
} from "@/lib/captain/reports/transaction-quantity-shared";

export { normalizeTransactionAmountEur } from "@/lib/captain/reports/transaction-amount-shared";
export { normalizeTransactionQuantity } from "@/lib/captain/reports/transaction-quantity-shared";

export const LOGBOOK_NAME_MAX_LENGTH = 128;

export type LogbookFormValues = {
  accountId: string;
  symbol: string;
  name: string;
  transactionType: TransactionType;
  transactionDate: string;
  quantity: string;
  price: string;
  amountEur: string;
  currency: string;
  fee: string;
  tax: string;
  exchange: string;
  notes: string;
  /** Shares before split — stock_split only. */
  splitFromQty: string;
  /** Shares after split — stock_split only. */
  splitToQty: string;
};

const EMPTY_SPLIT_FIELDS = {
  splitFromQty: "",
  splitToQty: "",
} as const;

export function isStockSplitTransactionType(
  transactionType: TransactionType | string,
): boolean {
  return transactionType === "stock_split";
}

/** Ledger form submit — keep BTC qty separate from portfolio-base value; sync cash when currencies match. */
export function normalizeLedgerSubmitValues(
  values: LogbookFormValues,
  accountType: string | null | undefined,
  baseCurrency = "EUR",
  network?: string | null,
): LogbookFormValues {
  if (!isLedgerLogbookAccountType(accountType)) {
    return values;
  }

  const next = { ...values, price: "" };
  const base = baseCurrency.trim().toUpperCase() || "EUR";
  const accountCurrency =
    values.currency.trim().toUpperCase() ||
    ledgerCurrencyForAccountType(accountType, base);

  if (isBtcWalletAccountType(accountType)) {
    // Quantity is the chain book symbol; fiat total is portfolio base.
    return {
      ...next,
      symbol: ledgerSymbolForAccountType(accountType, "BTC", network),
      currency: ledgerCurrencyForAccountType(accountType, base),
    };
  }

  if (isFiatLedgerAccountType(accountType)) {
    // Cash holdings are keyed by currency code — never leave a stale EUR symbol on a USD pot.
    const cash = {
      ...next,
      symbol: accountCurrency,
      currency: accountCurrency,
    };
    if (accountCurrency === base) {
      return {
        ...cash,
        amountEur: values.quantity.trim() ? values.quantity : values.amountEur,
        price: "1",
      };
    }
    return cash;
  }

  return next;
}

/** Normalize ledger + BTC exchange opening balance fields before payload build. */
export function prepareLogbookSubmitValues(
  values: LogbookFormValues,
  accountType: string | null | undefined,
  baseCurrency = "EUR",
  network?: string | null,
): LogbookFormValues {
  return normalizeBtcExchangeOpeningSubmitValues(
    normalizeLedgerSubmitValues(values, accountType, baseCurrency, network),
    accountType,
    baseCurrency,
  );
}

/** Shown when editing a legacy split row missing stock_split:from:to notes. */
export function stockSplitNotesRepairHint(row: LogbookRow): string | null {
  if (!isStockSplitTransactionType(row.transactionType)) return null;
  if (parseStockSplitNotes(row.notes)) return null;
  return "This split is missing ratio metadata. Enter shares before and after, then save to repair.";
}

/** Defaults when switching the logbook form to stock split. */
export function stockSplitFormDefaults(
  prev: LogbookFormValues,
): Partial<LogbookFormValues> {
  const ratio = parseStockSplitNotes(prev.notes);
  const toQty =
    prev.splitToQty.trim() || ratio?.toQty?.toString() || prev.quantity;
  const fromQty = prev.splitFromQty.trim() || ratio?.fromQty?.toString() || "";
  return {
    amountEur: "0",
    price: "",
    fee: "",
    tax: "",
    splitFromQty: fromQty,
    splitToQty: toQty,
    quantity: toQty,
    notes: "",
  };
}

export const TRANSACTION_TYPE_OPTIONS: {
  value: TransactionType;
  label: string;
}[] = [
  { value: "opening_balance", label: "Opening balance" },
  { value: "buy", label: "Buy" },
  { value: "sell", label: "Sell" },
  { value: "dividend", label: "Dividend" },
  { value: "stock_split", label: "Stock split" },
  { value: "transfer_in", label: "Transfer in" },
  { value: "transfer_out", label: "Transfer out" },
  { value: "fee", label: "Fee" },
];

export function normalizeLogbookSymbol(symbol: string) {
  return symbol.trim().toUpperCase();
}

/**
 * Symbol stored on an update.
 * A note or date edit resubmits the form, and a Bitcoin wallet form stamps the
 * chain ticker. That stamp must not move a legacy BTC row onto BTCB2.
 * A real symbol change, or a move onto another account, still follows the chain.
 */
export function nextLogbookUpdateSymbol(input: {
  accountType: string | null;
  network: string | null;
  patchSymbol: string | null | undefined;
  existingSymbol: string;
  accountChanged?: boolean;
}): string {
  const existing = normalizeLogbookSymbol(input.existingSymbol);
  const patched = input.patchSymbol?.trim()
    ? normalizeLogbookSymbol(input.patchSymbol)
    : "";
  if (!patched || patched === existing) return existing;
  const chain = ledgerSymbolForAccountType(
    input.accountType,
    existing,
    input.network,
  );
  if (!input.accountChanged && patched === chain && patched !== existing) {
    return existing;
  }
  return ledgerSymbolForAccountType(input.accountType, patched, input.network);
}

/** Market feed / instrument setup is for tradable assets — not balance ledgers. */
export function shouldShowLogbookInstrumentFeed(
  accountType: string | null | undefined,
  symbol: string,
  transactionType?: TransactionType | string,
): boolean {
  if (isLedgerLogbookAccountType(accountType)) return false;
  const normalized = normalizeLogbookSymbol(symbol);
  if (!normalized || isLogbookCashSymbol(normalized)) return false;
  if (
    isBtcExchangeAccountType(accountType) &&
    transactionType === "opening_balance" &&
    normalized === "BTC"
  ) {
    return false;
  }
  return true;
}

export function normalizeLogbookName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, LOGBOOK_NAME_MAX_LENGTH);
}

export function parseOptionalNumber(value: string): number | null {
  return parseGermanNumberInput(value);
}

export function parseOptionalMoney(value: string): number | null {
  return parseSignedGermanMoneyInput(value);
}

/**
 * On a cash account the quantity is an amount of money: `3.214` is 3214.
 * Shares and coins keep their decimals: `1.234` BTC is 1.234.
 */
export function parseLogbookQuantity(
  value: string,
  accountType: string | null | undefined,
): number | null {
  return isFiatLedgerAccountType(accountType)
    ? parseOptionalMoney(value)
    : parseOptionalNumber(value);
}

export function parseOptionalPrice(value: string): number | null {
  return parseGermanPriceInput(value);
}

export function parseRequiredNumber(value: string): number | null {
  const parsed = parseOptionalNumber(value);
  return parsed;
}

export function formatLogbookDateInput(
  value: string | null | undefined,
): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
}

export const LOGBOOK_CURRENCY_OPTIONS = SUPPORTED_CURRENCIES.map((code) => ({
  value: code,
  label: code,
}));

/** Keep user-picked trade currency unless the account actually changed. */
export function resolveLogbookCurrencyOnAccountChange(input: {
  prevAccountId: string;
  nextAccountId: string;
  prevCurrency: string;
  accountCurrency: string;
  forceApply: boolean;
  isCreate: boolean;
  currencyTouched: boolean;
}): string {
  const accountChanged = input.prevAccountId !== input.nextAccountId;
  if (accountChanged) return input.accountCurrency;
  if (input.forceApply && input.isCreate && !input.currencyTouched) {
    return input.accountCurrency;
  }
  return input.prevCurrency;
}

export type LogbookFormAccount = {
  id: string;
  accountType?: string | null;
  nativeCurrency?: string;
  /** `btc_wallet` chain. Blank is SHA-256. */
  network?: string | null;
};

export type ToFormValuesOptions = {
  baseCurrency?: string;
};

export function toFormValues(
  row: LogbookRow | null,
  defaultAccountId?: string,
  defaultTransactionType: TransactionType = "buy",
  accounts?: LogbookFormAccount[],
  options?: ToFormValuesOptions,
): LogbookFormValues {
  const portfolioBase =
    options?.baseCurrency?.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  if (!row) {
    const account =
      accounts?.find((entry) => entry.id === defaultAccountId) ?? accounts?.[0];
    const accountId = defaultAccountId ?? account?.id ?? "";
    const accountType = account?.accountType;
    const symbol = ledgerSymbolForAccountType(
      accountType,
      defaultSymbolForAccountType(
        accountType,
        account?.nativeCurrency,
        account?.network,
      ),
      account?.network,
    );
    const transactionType =
      defaultTransactionType !== "buy"
        ? defaultTransactionType
        : defaultTransactionTypeForAccountType(accountType);

    const btcOpening = isBtcExchangeOpeningBalanceForm(
      accountType,
      transactionType,
      symbol,
    );

    const ledgerCurrencyHint = isBtcWalletAccountType(accountType)
      ? portfolioBase
      : (account?.nativeCurrency ?? portfolioBase);

    return {
      accountId,
      symbol,
      name: "",
      transactionType,
      transactionDate: new Date().toISOString().slice(0, 10),
      quantity: "",
      price: "",
      amountEur: "",
      currency: btcOpening
        ? portfolioBase
        : ledgerCurrencyForAccountType(accountType, ledgerCurrencyHint),
      fee: "",
      tax: "",
      exchange: "",
      notes: "",
      ...EMPTY_SPLIT_FIELDS,
    };
  }

  const transactionType = row.transactionType as TransactionType;
  const splitRatio = parseStockSplitNotes(row.notes);
  const absQty = Math.abs(row.quantity);
  const account = accounts?.find((entry) => entry.id === row.accountId);
  const btcOpening = isBtcExchangeOpeningBalanceForm(
    account?.accountType,
    transactionType,
    row.symbol,
  );
  const baseAmount = normalizeTransactionAmountEur(
    transactionType,
    row.amountEur,
  );
  // Form amount field is native trade-currency cash (legacy name amountEur).
  // Prefer stored native `amount` so edit × locked fxRate does not double-convert.
  const nativeAmount = normalizeTransactionAmountEur(
    transactionType,
    row.amount != null && Number.isFinite(row.amount)
      ? row.amount
      : row.amountEur,
  );
  const isLedgerAccount = isLedgerLogbookAccountType(account?.accountType);
  // Ledger forms (cash / BTC wallet) never edit unit price — clear stale DB values
  // so preview cannot fall back to qty × price when fiat total is empty.
  const displayPrice = isLedgerAccount
    ? null
    : btcOpening
      ? btcOpeningBasePriceFromRow({
          quantity: row.quantity,
          amountBase: baseAmount,
          storedPrice: row.price,
          rowCurrency: row.currency ?? portfolioBase,
          baseCurrency: portfolioBase,
        })
      : row.price;

  const accountType = account?.accountType;
  const hydratedSymbol = ledgerSymbolForAccountType(
    accountType,
    row.symbol,
    account?.network,
  );
  const displayQty =
    transactionType === "opening_balance" &&
    openingBalanceKeepsSign({ accountType, symbol: hydratedSymbol })
      ? row.quantity
      : absQty;
  const hydratedCurrency = isBtcWalletAccountType(accountType)
    ? ledgerCurrencyForAccountType(accountType, portfolioBase)
    : btcOpening
      ? portfolioBase
      : row.currency?.trim().toUpperCase() || "EUR";

  // Cash multi-currency + BTC wallet: quantity is units (USD/BTC); amountEur form
  // field is portfolio-base total. Equities still use amountEur as native trade cash.
  const rowCurrency = hydratedCurrency;
  const formAmountIsPortfolioBase =
    isBtcWalletAccountType(accountType) ||
    (isFiatLedgerAccountType(accountType) && rowCurrency !== portfolioBase);
  const formAmountMagnitude =
    transactionType === "stock_split"
      ? 0
      : formAmountIsPortfolioBase
        ? Math.abs(baseAmount)
        : Math.abs(nativeAmount);

  return {
    accountId: row.accountId,
    symbol: hydratedSymbol,
    name: row.name ?? "",
    transactionType,
    transactionDate: formatLogbookDateInput(row.transactionDate),
    quantity: formatNumberForGermanInput(displayQty, {
      // Cash to the cent: `12,345` would be read back as thousands.
      maxFractionDigits: isFiatLedgerAccountType(accountType) ? 2 : 8,
      trimTrailingZeros: true,
      grouping: false,
    }),
    price:
      displayPrice != null
        ? formatNumberForGermanInput(displayPrice, {
            maxFractionDigits: 6,
            trimTrailingZeros: true,
            grouping: false,
          })
        : "",
    amountEur:
      transactionType === "stock_split"
        ? "0"
        : formatNumberForGermanInput(formAmountMagnitude, {
            maxFractionDigits: 2,
            minFractionDigits: 2,
            grouping: false,
          }),
    currency: hydratedCurrency,
    fee:
      logbookRowFeeTaxValue(row.fee, row.notes, row.externalRef) != null
        ? formatNumberForGermanInput(row.fee, {
            maxFractionDigits: 2,
            minFractionDigits: 2,
            grouping: false,
          })
        : "",
    tax:
      logbookRowFeeTaxValue(row.tax, row.notes, row.externalRef) != null
        ? formatNumberForGermanInput(row.tax, {
            maxFractionDigits: 2,
            minFractionDigits: 2,
            grouping: false,
          })
        : "",
    exchange: row.exchange ?? "",
    notes: transactionType === "stock_split" ? "" : (row.notes ?? ""),
    splitFromQty:
      transactionType === "stock_split" && splitRatio
        ? formatNumberForGermanInput(splitRatio.fromQty, {
            maxFractionDigits: 8,
            trimTrailingZeros: true,
            grouping: false,
          })
        : "",
    splitToQty:
      transactionType === "stock_split"
        ? formatNumberForGermanInput(splitRatio?.toQty ?? absQty, {
            maxFractionDigits: 8,
            trimTrailingZeros: true,
            grouping: false,
          })
        : "",
  };
}

/** Serialize numbers for Postgres `numeric` columns (dot decimal, never de-DE commas). */
export function toDecimalString(
  value: number | null | undefined,
): string | null {
  if (value == null || !Number.isFinite(value)) return null;
  const fixed = value.toFixed(8);
  const trimmed = fixed.replace(/\.?0+$/, "");
  return trimmed === "-0" ? "0" : trimmed || "0";
}

export const LOGBOOK_PAYLOAD_ERROR_CODES = [
  "invalidSymbol",
  "selectAccount",
  "invalidCurrency",
  "splitFromQty",
  "splitToQty",
  "splitQtySame",
  "quantityRequired",
  "invalidAmount",
  "invalidPrice",
  "baseTotalRequired",
  "btcOpeningTotalRequired",
  "btcOpeningBaseCurrency",
] as const;

export type LogbookPayloadErrorCode =
  (typeof LOGBOOK_PAYLOAD_ERROR_CODES)[number];

export type LogbookPayloadErrorParams = { code: string };

const LOGBOOK_PAYLOAD_ERROR_EN: Record<LogbookPayloadErrorCode, string> = {
  invalidSymbol: "Enter a valid ticker",
  selectAccount: "Select an account",
  invalidCurrency: "Select a valid currency",
  splitFromQty: "Enter shares before the split",
  splitToQty: "Enter shares after the split",
  splitQtySame: "Shares after the split must differ from shares before",
  quantityRequired: "Enter a quantity greater than zero",
  invalidAmount: "Enter a valid amount",
  invalidPrice: "Enter a price of 0 or more",
  baseTotalRequired: "Enter the total in {code}",
  btcOpeningTotalRequired: "Enter the amount paid for cost basis",
  btcOpeningBaseCurrency: "Enter amounts in {code}",
};

export type LogbookPayloadFail = {
  ok: false;
  code: LogbookPayloadErrorCode;
  message: string;
  params?: LogbookPayloadErrorParams;
};

function payloadFail(
  code: LogbookPayloadErrorCode,
  params?: LogbookPayloadErrorParams,
): LogbookPayloadFail {
  const template = LOGBOOK_PAYLOAD_ERROR_EN[code];
  const message = params?.code
    ? template.replaceAll("{code}", params.code)
    : template;
  return params
    ? { ok: false, code, message, params }
    : { ok: false, code, message };
}

export type LogbookTransactionPayload = {
  accountId: string;
  symbol: string;
  name: string | null;
  transactionType: TransactionType;
  transactionDate: string;
  quantity: number;
  price: number | null;
  amountEur: number;
  currency: string;
  fee: number | null;
  tax: number | null;
  exchange: string | null;
  notes: string | null;
};

export function buildLogbookTransactionPayload(
  values: LogbookFormValues,
  options?: { accountType?: string | null; baseCurrency?: string },
): { ok: true; payload: LogbookTransactionPayload } | LogbookPayloadFail {
  const symbol = normalizeLogbookSymbol(values.symbol);
  if (!symbol) {
    return payloadFail("invalidSymbol");
  }
  if (!values.accountId) {
    return payloadFail("selectAccount");
  }

  const currency = values.currency.trim().toUpperCase() || "EUR";
  if (!/^[A-Z]{3}$/.test(currency)) {
    return payloadFail("invalidCurrency");
  }

  if (isStockSplitTransactionType(values.transactionType)) {
    const fromQty = parseRequiredNumber(values.splitFromQty);
    const toQty = parseRequiredNumber(values.splitToQty);
    if (fromQty == null || fromQty <= 0) {
      return payloadFail("splitFromQty");
    }
    if (toQty == null || toQty <= 0) {
      return payloadFail("splitToQty");
    }
    if (fromQty === toQty) {
      return payloadFail("splitQtySame");
    }

    return {
      ok: true,
      payload: {
        accountId: values.accountId,
        symbol,
        name: normalizeLogbookName(values.name),
        transactionType: "stock_split",
        transactionDate: values.transactionDate,
        quantity: toQty,
        price: null,
        currency,
        amountEur: 0,
        fee: 0,
        tax: 0,
        exchange: values.exchange.trim() || null,
        notes: formatStockSplitNotes(fromQty, toQty),
      },
    };
  }

  const quantity = parseLogbookQuantity(values.quantity, options?.accountType);
  const keepOpeningSign =
    values.transactionType === "opening_balance" &&
    openingBalanceKeepsSign({
      accountType: options?.accountType,
      symbol,
    });
  if (quantity == null || !Number.isFinite(quantity)) {
    return payloadFail("quantityRequired");
  }
  if (keepOpeningSign) {
    if (quantity === 0) return payloadFail("quantityRequired");
  } else if (quantity <= 0) {
    return payloadFail("quantityRequired");
  }

  let amountEur = parseOptionalMoney(values.amountEur);
  if (amountEur == null) {
    if (isLogbookCashSymbol(symbol) || symbol === "BTC") {
      amountEur = 0;
    } else {
      return payloadFail("invalidAmount");
    }
  }

  const portfolioBase =
    options?.baseCurrency?.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;

  // Multi-fiat cash + BTC wallet: amountEur is portfolio-base total (required).
  if (
    cashLedgerNeedsBaseAmountField(
      options?.accountType,
      currency,
      portfolioBase,
    ) &&
    amountEur <= 0
  ) {
    return payloadFail("baseTotalRequired", { code: portfolioBase });
  }

  const isBtcExchangeOpening =
    isBtcExchangeAccountType(options?.accountType) &&
    values.transactionType === "opening_balance" &&
    symbol === "BTC";

  if (isBtcExchangeOpening) {
    if (amountEur <= 0) {
      return payloadFail("btcOpeningTotalRequired");
    }
    if (currency !== portfolioBase) {
      return payloadFail("btcOpeningBaseCurrency", { code: portfolioBase });
    }
  }

  const price = parseOptionalPrice(values.price);
  if (
    values.price.trim() &&
    (price == null || !Number.isFinite(price) || price < 0)
  ) {
    return payloadFail("invalidPrice");
  }

  return {
    ok: true,
    payload: {
      accountId: values.accountId,
      symbol,
      name: normalizeLogbookName(values.name),
      transactionType: values.transactionType,
      transactionDate: values.transactionDate,
      quantity: normalizeTransactionQuantity(values.transactionType, quantity, {
        keepOpeningSign,
      }),
      price,
      currency,
      amountEur: normalizeTransactionAmountEur(
        values.transactionType,
        amountEur,
      ),
      fee: parseOptionalMoney(values.fee),
      tax: parseOptionalMoney(values.tax),
      exchange: values.exchange.trim() || null,
      notes: values.notes.trim() || null,
    },
  };
}

/** Signed cash impact for the form preview (buy/outflow negative). */
export function estimateLogbookCashImpact(
  transactionType: TransactionType,
  amount: number | null,
  fee: number,
  tax: number,
): number | null {
  if (amount == null) return null;
  const extras = fee + tax;
  switch (transactionType) {
    case "buy":
    case "transfer_out":
    case "fee":
      return -(amount + extras);
    case "sell":
    case "dividend":
    case "transfer_in":
    case "opening_balance":
      return amount - extras;
    case "stock_split":
      return 0;
    default:
      return amount;
  }
}
