import { describe, expect, it } from "vitest";

import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import {
  resolveCashLinked,
  resolveFleetAccountsLinked,
  resolveHasAnyAccount,
  resolveHasPortfolioAccount,
} from "@/lib/captain/core/family-wealth-onboarding-shared";

function account(
  overrides: Partial<AccountSettingsRow> = {},
): AccountSettingsRow {
  return {
    id: "acc-1",
    name: "Test",
    slug: "test",
    accountType: "bank_cash",
    nativeCurrency: "EUR",
    ownerLabel: null,
    attribution: "unassigned",
    color: null,
    connectionStatus: "manual",
    isActive: true,
    iban: null,
    ibanLast4: null,
    hasStoredFullIban: false,
    institutionName: null,
    externalRef: null,
    network: null,
    notes: null,
    positionCount: 0,
    btcQuantity: 0,
    totalValue: 0,
    costBasisBase: 0,
    transactionCount: 0,
    netFlowEur: 0,
    cashValue: 0,
    btcValue: 0,
    equitiesValue: 0,
    ...overrides,
  };
}

describe("resolveHasAnyAccount", () => {
  it("is false with no accounts", () => {
    expect(resolveHasAnyAccount([])).toBe(false);
  });

  it("is true when at least one account exists", () => {
    expect(resolveHasAnyAccount([account()])).toBe(true);
  });
});

describe("resolveHasPortfolioAccount", () => {
  it("is false for cash-only shells", () => {
    expect(
      resolveHasPortfolioAccount([account({ accountType: "bank_cash" })]),
    ).toBe(false);
  });

  it("is false for loan-only shells", () => {
    expect(
      resolveHasPortfolioAccount([account({ accountType: "other" })]),
    ).toBe(false);
  });

  it("is true for portfolio and BTC accounts", () => {
    expect(
      resolveHasPortfolioAccount([account({ accountType: "bank_portfolio" })]),
    ).toBe(true);
    expect(
      resolveHasPortfolioAccount([account({ accountType: "btc_exchange" })]),
    ).toBe(true);
  });
});

describe("resolveCashLinked", () => {
  it("is true when treasury cash is positive", () => {
    expect(resolveCashLinked([], 100)).toBe(true);
  });

  it("is true when an account reports cash value", () => {
    expect(resolveCashLinked([account({ cashValue: 50 })], 0)).toBe(true);
  });

  it("is false for an empty bank_cash shell with no balance", () => {
    expect(resolveCashLinked([account({ accountType: "bank_cash" })], 0)).toBe(
      false,
    );
  });
});

describe("resolveFleetAccountsLinked", () => {
  it("is true for configured cash or portfolio accounts", () => {
    expect(
      resolveFleetAccountsLinked([account({ accountType: "bank_portfolio" })]),
    ).toBe(true);
  });

  it("is false for other account types without activity", () => {
    expect(
      resolveFleetAccountsLinked([account({ accountType: "btc_wallet" })]),
    ).toBe(false);
  });
});
