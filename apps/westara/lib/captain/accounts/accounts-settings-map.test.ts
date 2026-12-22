import { describe, expect, it } from "vitest";

import {
  fetchAccountHoldingBreakdowns,
  toSettingsRow,
} from "@/lib/captain/accounts/accounts-settings-map";
import type { CaptainDb } from "@/lib/db/with-user";

const baseRow = {
  id: "acc-1",
  name: "Giro",
  slug: "giro",
  accountType: "bank_cash",
  ownerLabel: null,
  attribution: "personal",
  color: null,
  connectionStatus: "manual",
  isActive: true,
};

function fakeDb(rows: unknown[]): CaptainDb {
  const chain = {
    select: () => chain,
    from: () => chain,
    innerJoin: () => chain,
    where: async () => rows,
  };
  return chain as unknown as CaptainDb;
}

describe("settings IBAN", () => {
  const fullIban = "DE89370400440532013000";

  it("drops a legacy full IBAN and keeps its last four", () => {
    const row = toSettingsRow({
      ...baseRow,
      iban: fullIban,
      ibanLast4: null,
    });
    expect(row.iban).toBeNull();
    expect(row.ibanLast4).toBe("3000");
    expect(JSON.stringify(row)).not.toContain(fullIban);
  });

  it("derives the last four like the server accept: a blank stored value falls back to the IBAN (S2-11)", () => {
    const row = toSettingsRow({
      ...baseRow,
      iban: fullIban,
      ibanLast4: "  ",
    });
    expect(row.ibanLast4).toBe("3000");
  });

  it("keeps a stored last four and still returns no IBAN", () => {
    const row = toSettingsRow({
      ...baseRow,
      iban: fullIban,
      ibanLast4: "3000",
    });
    expect(row.iban).toBeNull();
    expect(row.ibanLast4).toBe("3000");
    expect(JSON.stringify(row)).not.toContain(fullIban);
  });
});

describe("Konto native cash saldo", () => {
  it("sums cash quantity per symbol in its own currency", async () => {
    const breakdowns = await fetchAccountHoldingBreakdowns(
      fakeDb([
        {
          accountId: "acc-1",
          symbol: "EUR",
          assetClass: "cash",
          accountType: "bank_cash",
          marketValue: "1085.00",
          quantity: "1000",
        },
        {
          accountId: "acc-1",
          symbol: "usd",
          assetClass: "cash",
          accountType: "bank_cash",
          marketValue: "50.00",
          quantity: "50",
        },
        {
          accountId: "acc-1",
          symbol: "VWCE",
          assetClass: "etf",
          accountType: "broker",
          marketValue: "200.00",
          quantity: "2",
        },
      ]),
      ["user-1"],
    );
    expect(breakdowns.get("acc-1")?.cashQuantityBySymbol).toEqual({
      EUR: 1000,
      USD: 50,
    });
  });

  it("keeps a EUR Giro on a USD home in EUR beside the USD hero", () => {
    const row = toSettingsRow(
      { ...baseRow, nativeCurrency: "eur" },
      {
        positionCount: 1,
        totalValue: 1085,
        cashValue: 1085,
        cashQuantityBySymbol: { EUR: 1000 },
      },
    );
    expect(row.nativeCurrency).toBe("EUR");
    expect(row.totalValue).toBe(1085);
    expect(row.nativeCashBalance).toBe(1000);
  });

  it("has no native saldo when the account holds no cash in its currency", () => {
    const row = toSettingsRow(
      { ...baseRow, nativeCurrency: "CHF" },
      {
        positionCount: 1,
        totalValue: 50,
        cashQuantityBySymbol: { USD: 50 },
      },
    );
    expect(row.nativeCashBalance).toBeNull();
  });
});

describe("card holdings are debt, not cash (1000 / 5000 / -686.95)", () => {
  it("routes card EUR out of cashValue and cashQuantityBySymbol", async () => {
    const breakdowns = await fetchAccountHoldingBreakdowns(
      fakeDb([
        {
          accountId: "bank-1",
          symbol: "EUR",
          assetClass: "cash",
          accountType: "bank_cash",
          marketValue: 1000,
          quantity: 1000,
        },
        {
          accountId: "broker-1",
          symbol: "XAU",
          assetClass: "commodity",
          accountType: "broker",
          marketValue: 5000,
          quantity: 1,
        },
        {
          accountId: "card-1",
          symbol: "EUR",
          assetClass: "cash",
          accountType: "credit_card",
          marketValue: -686.95,
          quantity: -686.95,
        },
      ]),
      ["user-1"],
    );

    expect(breakdowns.get("bank-1")).toMatchObject({
      cashValue: 1000,
      debtValue: 0,
      equitiesValue: 0,
      cashQuantityBySymbol: { EUR: 1000 },
    });
    expect(breakdowns.get("broker-1")).toMatchObject({
      cashValue: 0,
      equitiesValue: 5000,
      cashQuantityBySymbol: {},
    });
    expect(breakdowns.get("card-1")).toMatchObject({
      cashValue: 0,
      debtValue: -686.95,
      equitiesValue: 0,
      cashQuantityBySymbol: {},
    });
  });
});
