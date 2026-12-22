/**
 * Pure account currency contracts — multi-fiat cash + settlement fiat for other types.
 * No React / DB / server-only.
 */

import {
  isBtcAccountType,
  isCashAccountType,
  isFiatLedgerAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import {
  DEFAULT_PORTFOLIO_BASE,
  normalizeCurrencyCode,
  SUPPORTED_CURRENCIES,
} from "@/lib/captain/fx/fx-shared";

/** Fiat codes allowed as account native / settlement currency (never BTC). */
export const FIAT_ACCOUNT_CURRENCIES = [
  "EUR",
  "USD",
  "CAD",
  "GBP",
  "CHF",
] as const;

export type FiatAccountCurrency = (typeof FIAT_ACCOUNT_CURRENCIES)[number];

const FIAT_SET = new Set<string>(FIAT_ACCOUNT_CURRENCIES);

export function isFiatAccountCurrency(
  code: string | null | undefined,
): boolean {
  if (!code?.trim()) return false;
  return FIAT_SET.has(normalizeCurrencyCode(code));
}

/**
 * Currency options for the account form select.
 * Cash / portfolio / BTC accounts: fiat only (BTC is an asset, not account native).
 * Other: full supported list without inventing extras.
 */
export function resolveAccountCurrencyOptions(
  accountType: string | null | undefined,
): readonly string[] {
  if (
    isCashAccountType(accountType) ||
    accountType === "bank_portfolio" ||
    isBtcAccountType(accountType)
  ) {
    return FIAT_ACCOUNT_CURRENCIES;
  }
  return SUPPORTED_CURRENCIES.filter((code) => code !== "BTC");
}

/** Default native currency for new accounts — always portfolio base (fiat). */
export function defaultAccountNativeCurrency(
  _accountType: string | null | undefined,
  portfolioBase: string = DEFAULT_PORTFOLIO_BASE,
): string {
  const base = normalizeCurrencyCode(portfolioBase) || DEFAULT_PORTFOLIO_BASE;
  if (isFiatAccountCurrency(base)) return base;
  return DEFAULT_PORTFOLIO_BASE;
}

/**
 * Normalize + validate native currency for persistence.
 * Rejects BTC and unknown codes for typed accounts that require fiat.
 */
export function normalizeAccountNativeCurrency(
  accountType: string | null | undefined,
  raw: string | null | undefined,
  portfolioBase: string = DEFAULT_PORTFOLIO_BASE,
): string {
  const fallback = defaultAccountNativeCurrency(accountType, portfolioBase);
  const code = raw?.trim() ? normalizeCurrencyCode(raw) : fallback;
  const allowed = resolveAccountCurrencyOptions(accountType);
  if (allowed.includes(code)) return code;
  return fallback;
}

export function accountNativeDiffersFromBase(
  nativeCurrency: string | null | undefined,
  portfolioBase: string = DEFAULT_PORTFOLIO_BASE,
): boolean {
  const native = normalizeCurrencyCode(nativeCurrency ?? "");
  const base = normalizeCurrencyCode(portfolioBase) || DEFAULT_PORTFOLIO_BASE;
  if (native?.length !== 3) return false;
  return native !== base;
}

/** True when the title already carries the ISO code as its own token. */
export function accountNameIncludesCurrencyCode(
  name: string,
  code: string,
): boolean {
  const token = normalizeCurrencyCode(code);
  if (token.length !== 3) return false;
  return new RegExp(`(?:^|[^A-Z])${token}(?:[^A-Z]|$)`).test(
    name.toUpperCase(),
  );
}

/**
 * List whisper when native ≠ portfolio base (Revolut USD / GBP vs EUR).
 * ISO code only — not a flag. Hidden for BTC and when the name already
 * includes the code (so “Revolut USD” does not become “Revolut USD USD”).
 */
export function accountListNativeCurrencyCue(
  nativeCurrency: string | null | undefined,
  portfolioBase: string | null | undefined,
  options?: {
    accountName?: string | null;
    accountType?: string | null;
  },
): string | null {
  if (isBtcAccountType(options?.accountType ?? undefined)) return null;
  if (
    !accountNativeDiffersFromBase(nativeCurrency, portfolioBase ?? undefined)
  ) {
    return null;
  }
  const code = normalizeCurrencyCode(nativeCurrency ?? "");
  if (code.length !== 3) return null;
  if (
    options?.accountName &&
    accountNameIncludesCurrencyCode(options.accountName, code)
  ) {
    return null;
  }
  return code;
}

/**
 * Cash ledger: second “base value” field only when native ≠ portfolio base
 * (FX settlement). Same-base cash uses quantity alone.
 * BTC wallet always needs portfolio-base fiat total.
 */
export function cashLedgerNeedsBaseAmountField(
  accountType: string | null | undefined,
  nativeOrTradeCurrency: string | null | undefined,
  portfolioBase: string = DEFAULT_PORTFOLIO_BASE,
): boolean {
  if (accountType === "btc_wallet") return true;
  if (!isFiatLedgerAccountType(accountType)) return false;
  return accountNativeDiffersFromBase(nativeOrTradeCurrency, portfolioBase);
}

export function assertValidAccountNativeCurrency(
  accountType: string | null | undefined,
  nativeCurrency: string | null | undefined,
): { ok: true; currency: string } | { ok: false; code: "INVALID_CURRENCY" } {
  const code = nativeCurrency?.trim()
    ? normalizeCurrencyCode(nativeCurrency)
    : "";
  if (code?.length !== 3) {
    return { ok: false, code: "INVALID_CURRENCY" };
  }
  const allowed = resolveAccountCurrencyOptions(accountType);
  if (!allowed.includes(code)) {
    return { ok: false, code: "INVALID_CURRENCY" };
  }
  return { ok: true, currency: code };
}
