import { describe, expect, it } from "vitest";

import {
  accountDeleteReassignCandidates,
  accountDeleteReassignCompatible,
  accountLinkedInventoryHasBookings,
  accountLinkedInventoryIsEmpty,
  accountSettingsLooksEmpty,
  emptyAccountLinkedInventory,
} from "@/lib/captain/accounts/accounts-linked-inventory-shared";

describe("accountLinkedInventoryIsEmpty", () => {
  it("is empty only when nothing is attached", () => {
    expect(accountLinkedInventoryIsEmpty(emptyAccountLinkedInventory())).toBe(
      true,
    );
    expect(
      accountLinkedInventoryIsEmpty({
        ...emptyAccountLinkedInventory(),
        actuals: 12,
      }),
    ).toBe(false);
    expect(
      accountLinkedInventoryIsEmpty({
        ...emptyAccountLinkedInventory(),
        bankLink: true,
      }),
    ).toBe(false);
  });
});

describe("accountSettingsLooksEmpty", () => {
  it("treats Actuals and a bank link as not empty", () => {
    const base = {
      positionCount: 0,
      transactionCount: 0,
      actualsCount: 0,
      statementCount: 0,
      hasBankLink: false,
      hasWatchOnly: false,
    };
    expect(accountSettingsLooksEmpty(base)).toBe(true);
    expect(accountSettingsLooksEmpty({ ...base, actualsCount: 3 })).toBe(false);
    expect(accountSettingsLooksEmpty({ ...base, hasBankLink: true })).toBe(
      false,
    );
    expect(accountSettingsLooksEmpty({ ...base, transactionCount: 1 })).toBe(
      false,
    );
  });
});

describe("accountLinkedInventoryHasBookings", () => {
  it("is true for Actuals, Activity, or statements — not a bank link alone", () => {
    expect(
      accountLinkedInventoryHasBookings(emptyAccountLinkedInventory()),
    ).toBe(false);
    expect(
      accountLinkedInventoryHasBookings({
        ...emptyAccountLinkedInventory(),
        bankLink: true,
      }),
    ).toBe(false);
    expect(
      accountLinkedInventoryHasBookings({
        ...emptyAccountLinkedInventory(),
        actuals: 1,
      }),
    ).toBe(true);
    expect(
      accountLinkedInventoryHasBookings({
        ...emptyAccountLinkedInventory(),
        activity: 2,
      }),
    ).toBe(true);
    expect(
      accountLinkedInventoryHasBookings({
        ...emptyAccountLinkedInventory(),
        statements: 1,
      }),
    ).toBe(true);
  });
});

describe("accountDeleteReassignCompatible", () => {
  it("lets cash Actuals move onto cash or other of the same currency", () => {
    expect(
      accountDeleteReassignCompatible({
        sourceType: "bank_cash",
        targetType: "bank_cash",
        sourceCurrency: "EUR",
        targetCurrency: "eur",
      }),
    ).toBe(true);
    expect(
      accountDeleteReassignCompatible({
        sourceType: "bank_cash",
        targetType: "loan",
        sourceCurrency: "EUR",
        targetCurrency: "EUR",
      }),
    ).toBe(true);
    expect(
      accountDeleteReassignCompatible({
        sourceType: "loan",
        targetType: "bank_cash",
        sourceCurrency: "EUR",
        targetCurrency: "EUR",
      }),
    ).toBe(true);
    expect(
      accountDeleteReassignCompatible({
        sourceType: "membership",
        targetType: "bank_cash",
      }),
    ).toBe(false);
    expect(
      accountDeleteReassignCompatible({
        sourceType: "membership",
        targetType: "membership",
      }),
    ).toBe(true);
    expect(
      accountDeleteReassignCompatible({
        sourceType: "bank_cash",
        targetType: "bank_portfolio",
        sourceCurrency: "EUR",
        targetCurrency: "EUR",
      }),
    ).toBe(false);
    expect(
      accountDeleteReassignCompatible({
        sourceType: "bank_cash",
        targetType: "bank_cash",
        sourceCurrency: "EUR",
        targetCurrency: "USD",
      }),
    ).toBe(false);
  });

  it("keeps depot and BTC on the same type", () => {
    expect(
      accountDeleteReassignCompatible({
        sourceType: "bank_portfolio",
        targetType: "bank_portfolio",
      }),
    ).toBe(true);
    expect(
      accountDeleteReassignCompatible({
        sourceType: "btc_wallet",
        targetType: "btc_exchange",
      }),
    ).toBe(false);
    expect(
      accountDeleteReassignCompatible({
        sourceType: "home",
        targetType: "home",
      }),
    ).toBe(false);
  });
});

describe("accountDeleteReassignCandidates", () => {
  const giro = {
    id: "a",
    accountType: "bank_cash",
    nativeCurrency: "EUR",
    ownerLabel: "MB",
    isActive: true,
  };

  it("drops self, inactive, other owner, and incompatible types", () => {
    const rows = [
      giro,
      { ...giro, id: "b", ownerLabel: "MB" },
      { ...giro, id: "c", ownerLabel: "Partner" },
      { ...giro, id: "d", accountType: "bank_portfolio" },
      { ...giro, id: "e", nativeCurrency: "USD" },
      { ...giro, id: "f", isActive: false },
    ];
    expect(
      accountDeleteReassignCandidates(giro, rows).map((row) => row.id),
    ).toEqual(["b"]);
  });

  it("does not cross-offer blank Inhaber as the same owner", () => {
    const blank = { ...giro, ownerLabel: "" };
    const otherBlank = { ...giro, id: "b", ownerLabel: null };
    expect(accountDeleteReassignCandidates(blank, [blank, otherBlank])).toEqual(
      [],
    );
  });
});
