import { describe, expect, it } from "vitest";

import { computeAccountsStats } from "@/components/captain/accounts/accounts-summary-stats";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";

function row(over: Partial<AccountSettingsRow>): AccountSettingsRow {
  return {
    id: "a",
    accountType: "bank_cash",
    nativeCurrency: "EUR",
    positionCount: 0,
    cashValue: 0,
    btcValue: 0,
    equitiesValue: 0,
    ...over,
  } as AccountSettingsRow;
}

describe("computeAccountsStats", () => {
  it("counts depot positions only and lists cash currencies once, sorted", () => {
    const stats = computeAccountsStats([
      row({ id: "depot", accountType: "bank_portfolio", positionCount: 4 }),
      row({ id: "btc", accountType: "btc_wallet", positionCount: 9 }),
      row({ id: "usd", nativeCurrency: "usd", cashValue: 50 }),
      row({ id: "eur", cashValue: 100, positionCount: 3 }),
      row({ id: "eur2", cashValue: 20 }),
      row({ id: "chf-empty", nativeCurrency: "CHF", cashValue: 0 }),
    ]);
    expect(stats.accounts).toBe(6);
    expect(stats.positions).toBe(4);
    expect(stats.cashValue).toBe(170);
    expect(stats.cashCurrencies).toEqual(["EUR", "USD"]);
  });

  it("returns zeros for an empty list", () => {
    const stats = computeAccountsStats([]);
    expect(stats.accounts).toBe(0);
    expect(stats.positions).toBe(0);
    expect(stats.cashValue).toBe(0);
    expect(stats.cashCurrencies).toEqual([]);
  });
});
