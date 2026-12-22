import {
  btcWalletBookSymbol,
  btcWalletChainOrBitcoin,
  btcWalletLedgerSymbol,
} from "@/lib/captain/accounts/btc-wallet-chain-shared";
import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";
import {
  DEFAULT_FORMAT_LOCALE,
  formatMoney,
} from "@/lib/captain/core/formatters";
import type { AccountType, TransactionType } from "@/lib/captain/core/types";
import {
  defaultAssetClassForAccountType,
  defaultSymbolForAccountType,
} from "@/lib/captain/pricing/instrument-identity-shared";

export { defaultAssetClassForAccountType, defaultSymbolForAccountType };

export function isCashAccountType(
  accountType: string | null | undefined,
): boolean {
  return accountType === "bank_cash";
}

export function isMembershipAccountType(
  accountType: string | null | undefined,
): boolean {
  return accountType === "membership";
}

/**
 * Cash and a cooperative share. Both store a currency amount.
 * Cash still feeds Istwerte. A share does not.
 */
export function isFiatLedgerAccountType(
  accountType: string | null | undefined,
): boolean {
  return isCashAccountType(accountType) || isMembershipAccountType(accountType);
}

export function isBtcWalletAccountType(
  accountType: string | null | undefined,
): boolean {
  return accountType === "btc_wallet";
}

export function isBtcExchangeAccountType(
  accountType: string | null | undefined,
): boolean {
  return accountType === "btc_exchange";
}

export function isBtcAccountType(
  accountType: string | null | undefined,
): boolean {
  return accountType === "btc_wallet" || accountType === "btc_exchange";
}

/**
 * Types that host Istwerte (`budget_transactions`).
 * Cash is the household box (Giro, savings, petty cash).
 * Loan (and leftover `other`) keeps instalments on Istwerte.
 * Membership is a share — not an Istwerte host. Depot and BTC stay on the logbook.
 */
export function accountTypeFeedsActuals(
  accountType: string | null | undefined,
): boolean {
  return (
    isCashAccountType(accountType ?? undefined) ||
    accountType === "credit_card" ||
    accountType === "loan" ||
    accountType === "other"
  );
}

/** Cash, a cooperative share, and BTC wallets — balance ledgers, not tradable-asset forms. */
export function isLedgerLogbookAccountType(
  accountType: string | null | undefined,
): boolean {
  return (
    isFiatLedgerAccountType(accountType) || isBtcWalletAccountType(accountType)
  );
}

export const LEDGER_LOGBOOK_TRANSACTION_TYPES: TransactionType[] = [
  "opening_balance",
  "transfer_in",
  "transfer_out",
];

export function normalizeLedgerTransactionType(
  accountType: string | null | undefined,
  transactionType: TransactionType,
): TransactionType {
  if (!isLedgerLogbookAccountType(accountType)) return transactionType;
  return LEDGER_LOGBOOK_TRANSACTION_TYPES.includes(transactionType)
    ? transactionType
    : defaultTransactionTypeForAccountType(accountType);
}

export function ledgerAmountUnitForAccountType(
  accountType: string | null | undefined,
  currency = "EUR",
  network?: string | null,
): string {
  const booked = btcWalletLedgerSymbol(accountType, network);
  if (booked) return booked;
  return currency.trim().toUpperCase() || "EUR";
}

export function ledgerBaseValueLabel(baseCurrency = "EUR"): string {
  const code = baseCurrency.trim().toUpperCase() || "EUR";
  return `Fiat price (${code})`;
}

/** Clarifies that fiat price is the total for the entry, not a per-unit quote. */
export function ledgerBaseValueHint(
  accountType: string | null | undefined,
  baseCurrency = "EUR",
  network?: string | null,
): string {
  const code = baseCurrency.trim().toUpperCase() || "EUR";
  if (isBtcWalletAccountType(accountType)) {
    const unit = btcWalletBookSymbol(btcWalletChainOrBitcoin(network));
    return unit === "BTCB2"
      ? `Amount paid in ${code} — not the price per Bitcoin XBT`
      : `Amount paid in ${code} — not the price per Bitcoin BTC`;
  }
  return `Total amount in ${code} for this entry.`;
}

/** Unit cost in portfolio base: |total fiat| ÷ BTC amount. */
export function ledgerBtcPricePerUnit(
  btcAmount: number | null | undefined,
  fiatTotal: number | null | undefined,
): number | null {
  if (
    btcAmount == null ||
    fiatTotal == null ||
    !Number.isFinite(btcAmount) ||
    !Number.isFinite(fiatTotal) ||
    btcAmount <= 0
  ) {
    return null;
  }
  // Match trade preview: amounts are display magnitudes (unsigned).
  const unit = Math.abs(fiatTotal) / btcAmount;
  return Number.isFinite(unit) ? unit : null;
}

export function ledgerPricePerBtcLabel(
  baseCurrency = "EUR",
  network?: string | null,
): string {
  const code = baseCurrency.trim().toUpperCase() || "EUR";
  const unit = btcWalletBookSymbol(btcWalletChainOrBitcoin(network));
  return unit === "BTCB2"
    ? `Price per Bitcoin XBT (${code})`
    : `Price per Bitcoin BTC (${code})`;
}

/** Summary/display helper for BTC wallet ledger: unit price in portfolio base. */
export function formatLedgerBtcUnitPricePreview(input: {
  btcAmount: number | null | undefined;
  fiatTotal: number | null | undefined;
  baseCurrency: string;
  formatLocale?: string;
}): {
  pricePerBtc: number | null;
  formatted: string;
} {
  const pricePerBtc = ledgerBtcPricePerUnit(input.btcAmount, input.fiatTotal);
  const code = input.baseCurrency.trim().toUpperCase() || "EUR";
  const formatLocale = input.formatLocale ?? DEFAULT_FORMAT_LOCALE;
  return {
    pricePerBtc,
    formatted:
      pricePerBtc != null
        ? formatMoney(pricePerBtc, code, true, formatLocale)
        : "—",
  };
}

export function ledgerQuantityFieldLabel(
  accountType: string | null | undefined,
  currency = "EUR",
  network?: string | null,
): string {
  const booked = btcWalletLedgerSymbol(accountType, network);
  if (booked === "BTCB2") return "Bitcoin XBT amount";
  if (booked === "BTC") return "Bitcoin BTC amount";
  return `Amount (${ledgerAmountUnitForAccountType(accountType, currency, network)})`;
}

/**
 * Trade-currency code stored on ledger rows.
 * - Cash: account native currency.
 * - BTC wallet: portfolio base fiat (amount fields are cost in base). Quantity is BTC;
 *   never store "BTC" as currency (that falsely triggers the non-base FX badge in G/V).
 */
export function ledgerCurrencyForAccountType(
  accountType: string | null | undefined,
  /** Cash: account native. BTC wallet: portfolio base (never pass "BTC"). */
  currencyHint = "EUR",
): string {
  const code = currencyHint.trim().toUpperCase() || "EUR";
  if (isBtcWalletAccountType(accountType)) {
    // Wrong native "BTC" on the account → fall back to EUR (callers should pass portfolio base).
    return code === "BTC" || code.length !== 3 ? "EUR" : code;
  }
  return code;
}

/** Wallet ledger rows use the chain book symbol (BTC or BTCB2). */
export function ledgerSymbolForAccountType(
  accountType: string | null | undefined,
  symbol: string,
  network?: string | null,
): string {
  return (
    btcWalletLedgerSymbol(accountType, network) ?? symbol.trim().toUpperCase()
  );
}

export function ledgerLogbookEditTitle(
  accountType: string | null | undefined,
): string {
  if (isCashAccountType(accountType)) return "Edit booking";
  if (isMembershipAccountType(accountType)) return "Edit share";
  if (isBtcWalletAccountType(accountType)) return "Edit Bitcoin BTC entry";
  return "Edit transaction";
}

export function ledgerLogbookCreateBreadcrumb(
  accountType: string | null | undefined,
): string {
  if (isCashAccountType(accountType)) return "Record cash movement";
  if (isMembershipAccountType(accountType)) return "Record a share";
  if (isBtcWalletAccountType(accountType)) return "Record Bitcoin BTC balance";
  return "Log new transaction";
}

export function defaultTransactionTypeForAccountType(
  accountType: string | null | undefined,
): TransactionType {
  if (isLedgerLogbookAccountType(accountType)) return "opening_balance";
  if (isBtcExchangeAccountType(accountType)) return "opening_balance";
  return "buy";
}

export function orderedTransactionTypesForAccountType(
  accountType: string | null | undefined,
): TransactionType[] {
  if (isLedgerLogbookAccountType(accountType)) {
    return LEDGER_LOGBOOK_TRANSACTION_TYPES;
  }
  if (isBtcExchangeAccountType(accountType)) {
    return [
      "opening_balance",
      "buy",
      "sell",
      "transfer_in",
      "transfer_out",
      "fee",
    ];
  }
  if (isBtcAccountType(accountType)) {
    return [
      "buy",
      "sell",
      "transfer_in",
      "transfer_out",
      "opening_balance",
      "fee",
    ];
  }
  return [
    "buy",
    "sell",
    "dividend",
    "transfer_in",
    "transfer_out",
    "stock_split",
    "opening_balance",
    "fee",
  ];
}

export function logbookFormTitleForAccountType(
  accountType: string | null | undefined,
  isCreate: boolean,
  transactionType?: TransactionType,
): string {
  if (!isCreate) {
    if (isCashAccountType(accountType)) return "Edit booking";
    if (isMembershipAccountType(accountType)) return "Edit share";
    if (isBtcWalletAccountType(accountType)) return "Edit Bitcoin BTC entry";
    return "Edit transaction";
  }
  if (isCashAccountType(accountType)) return "Record cash movement";
  if (isMembershipAccountType(accountType)) return "Record a share";
  if (isBtcWalletAccountType(accountType)) return "Record Bitcoin BTC balance";
  if (
    isBtcExchangeAccountType(accountType) &&
    transactionType === "opening_balance"
  ) {
    return "Set BTC opening balance";
  }
  if (isBtcAccountType(accountType)) return "Log BTC transaction";
  return "Log a trade";
}

export function logbookFormDescriptionForAccountType(
  accountType: string | null | undefined,
  isCreate: boolean,
  transactionType?: TransactionType,
): string {
  if (!isCreate) {
    return "Update amount, date, or notes for this Activity entry.";
  }
  if (isCashAccountType(accountType)) {
    return "Set an opening balance or record deposits and withdrawals.";
  }
  if (isMembershipAccountType(accountType)) {
    return "Set an opening balance, or record a payment in or a repayment.";
  }
  if (isBtcWalletAccountType(accountType)) {
    return "On a manual wallet, set an opening balance or record deposits and withdrawals.";
  }
  if (
    isBtcExchangeAccountType(accountType) &&
    transactionType === "opening_balance"
  ) {
    return "Record BTC you already hold on this exchange — quantity and purchase cost for Fleet.";
  }
  if (isBtcAccountType(accountType)) {
    return "Record buys, sells, or transfers — connect market data for new symbols.";
  }
  return "Record the trade — connect market data inline when the symbol is new.";
}

export function accountTypeForForm(
  accountType: string | null | undefined,
): AccountType | undefined {
  if (!accountType) return undefined;
  return accountType as AccountType;
}

export function cashLogbookTransactionType(positionCount = 0): TransactionType {
  return positionCount === 0 ? "opening_balance" : "transfer_in";
}

/** Live AIS / eToro / connected hub — broker is SoT. */
export function accountLiveBookBlocksManualLedger(input: {
  connectionStatus?: string | null;
  hasBankLink?: boolean;
  hasEtoroConnect?: boolean;
  hasWealthapiConnect?: boolean;
}): boolean {
  if (input.hasBankLink || input.hasEtoroConnect || input.hasWealthapiConnect) {
    return true;
  }
  return (
    input.connectionStatus === "connected" || input.connectionStatus === "error"
  );
}

/**
 * i18n key under `accounts.detail.primaryActions` (all 11 locales).
 * Render with t("detail.primaryActions." + labelKey); never show the key itself.
 */
export type PrimaryLogbookActionLabelKey =
  | "setOpeningBalance"
  | "recordDeposit"
  | "logBtcTrade"
  | "addTransaction";

export function primaryLogbookActionForAccount(account: {
  id: string;
  accountType: string;
  positionCount?: number;
  /** Cash multi-fiat: native currency becomes create-sheet symbol. */
  nativeCurrency?: string | null;
  /** `btc_wallet` chain (`bitcoin` | `xbt`). Blank is SHA-256. */
  network?: string | null;
  /**
   * Watch-only on btc_wallet: `true` connected, `false` not, `null` loading.
   * Connected or loading → suppress funding CTA (chain is SoT / avoid flash).
   * Omit/`undefined` → not connected (compat for pure call sites).
   */
  hasBtcWatchConnection?: boolean | null;
  /** Live AIS / eToro / connected hub — broker is SoT, no manual Add transaction. */
  connectionStatus?: string | null;
  hasBankLink?: boolean;
  hasEtoroConnect?: boolean;
  hasWealthapiConnect?: boolean;
}): {
  href: string;
  labelKey: PrimaryLogbookActionLabelKey;
  transactionType: TransactionType;
} | null {
  const base = `/log?create=1&accountId=${account.id}`;
  // Loans and leftover other book Istwerte. A share uses the amount ledger.
  if (account.accountType === "loan" || account.accountType === "other") {
    return null;
  }
  if (accountLiveBookBlocksManualLedger(account)) return null;
  if (isFiatLedgerAccountType(account.accountType)) {
    const transactionType = cashLogbookTransactionType(
      account.positionCount ?? 0,
    );
    const symbol = defaultSymbolForAccountType(
      account.accountType,
      account.nativeCurrency ?? "EUR",
    );
    return {
      href: `${base}&type=${transactionType}&symbol=${encodeURIComponent(symbol)}`,
      labelKey:
        transactionType === "opening_balance"
          ? "setOpeningBalance"
          : "recordDeposit",
      transactionType,
    };
  }
  if (isBtcWalletAccountType(account.accountType)) {
    // Watch-only: chain is SoT — hide while connected or status unknown.
    if (
      account.hasBtcWatchConnection === true ||
      account.hasBtcWatchConnection === null
    ) {
      return null;
    }
    const transactionType = cashLogbookTransactionType(
      account.positionCount ?? 0,
    );
    const symbol = btcWalletLedgerSymbol(account.accountType, account.network);
    return {
      href: `${base}&type=${transactionType}&symbol=${symbol ?? "BTC"}`,
      labelKey:
        transactionType === "opening_balance"
          ? "setOpeningBalance"
          : "recordDeposit",
      transactionType,
    };
  }
  if (isBtcExchangeAccountType(account.accountType)) {
    const isEmpty = (account.positionCount ?? 0) === 0;
    const transactionType = isEmpty ? "opening_balance" : "buy";
    return {
      href: `${base}&type=${transactionType}&symbol=BTC`,
      labelKey: isEmpty ? "setOpeningBalance" : "logBtcTrade",
      transactionType,
    };
  }
  if (isBtcAccountType(account.accountType)) {
    return {
      href: `${base}&type=buy&symbol=BTC`,
      labelKey: "logBtcTrade",
      transactionType: "buy",
    };
  }
  return {
    href: base,
    labelKey: "addTransaction",
    transactionType: "buy",
  };
}

export function quickLogActionForAccount(
  account: {
    accountType: string;
    positionCount?: number;
    /** Cash multi-fiat: native currency becomes the ledger symbol. */
    nativeCurrency?: string | null;
    /** `btc_wallet` chain. Blank is SHA-256 Bitcoin. */
    network?: string | null;
  },
  options?: { symbolOverride?: string },
): {
  transactionType: TransactionType;
  symbol: string;
} | null {
  // Loans and leftover other book Istwerte. A share uses the amount ledger.
  if (account.accountType === "loan" || account.accountType === "other") {
    return null;
  }
  if (isIlliquidAccountType(account.accountType)) return null;
  if (isFiatLedgerAccountType(account.accountType)) {
    const transactionType = cashLogbookTransactionType(
      account.positionCount ?? 1,
    );
    return {
      transactionType,
      symbol: defaultSymbolForAccountType(
        account.accountType,
        account.nativeCurrency ?? "EUR",
      ),
    };
  }
  if (isBtcWalletAccountType(account.accountType)) {
    const transactionType = cashLogbookTransactionType(
      account.positionCount ?? 1,
    );
    return {
      transactionType,
      symbol:
        btcWalletLedgerSymbol(account.accountType, account.network) ?? "BTC",
    };
  }
  if (isBtcExchangeAccountType(account.accountType)) {
    const isEmpty = (account.positionCount ?? 0) === 0;
    return {
      transactionType: isEmpty ? "opening_balance" : "buy",
      symbol: options?.symbolOverride ?? "BTC",
    };
  }
  if (isBtcAccountType(account.accountType)) {
    return {
      transactionType: "buy",
      symbol: options?.symbolOverride ?? "BTC",
    };
  }
  return {
    transactionType: "buy",
    symbol:
      options?.symbolOverride ??
      defaultSymbolForAccountType(account.accountType),
  };
}
