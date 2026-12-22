import { describe, expect, it } from "vitest";

import {
  accountListNativeCurrencyCue,
  accountNameIncludesCurrencyCode,
  accountNativeDiffersFromBase,
  assertValidAccountNativeCurrency,
  cashLedgerNeedsBaseAmountField,
  defaultAccountNativeCurrency,
  FIAT_ACCOUNT_CURRENCIES,
  isFiatAccountCurrency,
  normalizeAccountNativeCurrency,
  resolveAccountCurrencyOptions,
} from "@/lib/captain/accounts/account-currency-shared";

describe("account-currency-shared", () => {
  it("lists fiat-only options for cash and BTC accounts", () => {
    expect(resolveAccountCurrencyOptions("bank_cash")).toEqual([
      ...FIAT_ACCOUNT_CURRENCIES,
    ]);
    expect(resolveAccountCurrencyOptions("btc_wallet")).not.toContain("BTC");
    expect(resolveAccountCurrencyOptions("bank_portfolio")).not.toContain(
      "BTC",
    );
  });

  it("defaults native to portfolio base", () => {
    expect(defaultAccountNativeCurrency("bank_cash", "EUR")).toBe("EUR");
    expect(defaultAccountNativeCurrency("bank_cash", "usd")).toBe("USD");
    expect(defaultAccountNativeCurrency("bank_cash", "BTC")).toBe("EUR");
  });

  it("normalizes and rejects BTC native for cash", () => {
    expect(normalizeAccountNativeCurrency("bank_cash", "btc", "EUR")).toBe(
      "EUR",
    );
    expect(normalizeAccountNativeCurrency("bank_cash", "USD", "EUR")).toBe(
      "USD",
    );
    expect(normalizeAccountNativeCurrency("bank_cash", null, "CHF")).toBe(
      "CHF",
    );
  });

  it("detects native ≠ base", () => {
    expect(accountNativeDiffersFromBase("USD", "EUR")).toBe(true);
    expect(accountNativeDiffersFromBase("eur", "EUR")).toBe(false);
    expect(accountNativeDiffersFromBase("", "EUR")).toBe(false);
  });

  it("treats ISO codes in the title as a standalone token", () => {
    expect(accountNameIncludesCurrencyCode("Revolut USD", "USD")).toBe(true);
    expect(accountNameIncludesCurrencyCode("usd personal", "USD")).toBe(true);
    expect(accountNameIncludesCurrencyCode("USD", "usd")).toBe(true);
    expect(accountNameIncludesCurrencyCode("Revolut", "USD")).toBe(false);
    expect(accountNameIncludesCurrencyCode("USDCASH", "USD")).toBe(false);
  });

  it("whispers native ISO on the list only when it differs from base", () => {
    expect(
      accountListNativeCurrencyCue("USD", "EUR", {
        accountName: "Revolut",
        accountType: "bank_cash",
      }),
    ).toBe("USD");
    expect(
      accountListNativeCurrencyCue("gbp", "EUR", {
        accountName: "Personal",
        accountType: "bank_cash",
      }),
    ).toBe("GBP");
    expect(
      accountListNativeCurrencyCue("USD", "EUR", {
        accountName: "Revolut USD",
        accountType: "bank_cash",
      }),
    ).toBeNull();
    expect(
      accountListNativeCurrencyCue("EUR", "EUR", {
        accountName: "Giro",
        accountType: "bank_cash",
      }),
    ).toBeNull();
    expect(
      accountListNativeCurrencyCue("USD", "EUR", {
        accountName: "Kraken",
        accountType: "btc_exchange",
      }),
    ).toBeNull();
  });

  it("shows cash base amount field only when FX applies", () => {
    expect(cashLedgerNeedsBaseAmountField("bank_cash", "EUR", "EUR")).toBe(
      false,
    );
    expect(cashLedgerNeedsBaseAmountField("bank_cash", "USD", "EUR")).toBe(
      true,
    );
    expect(cashLedgerNeedsBaseAmountField("btc_wallet", "EUR", "EUR")).toBe(
      true,
    );
    expect(cashLedgerNeedsBaseAmountField("bank_portfolio", "USD", "EUR")).toBe(
      false,
    );
    expect(cashLedgerNeedsBaseAmountField("membership", "EUR", "EUR")).toBe(
      false,
    );
    expect(cashLedgerNeedsBaseAmountField("membership", "USD", "EUR")).toBe(
      true,
    );
  });

  it("asserts valid fiat codes", () => {
    expect(assertValidAccountNativeCurrency("bank_cash", "USD")).toEqual({
      ok: true,
      currency: "USD",
    });
    expect(assertValidAccountNativeCurrency("bank_cash", "BTC").ok).toBe(false);
    expect(isFiatAccountCurrency("EUR")).toBe(true);
    expect(isFiatAccountCurrency("BTC")).toBe(false);
  });
});
