import { describe, expect, it } from "vitest";
import { formatLogbookNativeMoneyTotal } from "@/lib/captain/reports/logbook-native-money-shared";
import {
  canCombineLogbookQuantityTotals,
  classifyLogbookQuantityUnit,
  collectLogbookQuantityByCurrency,
  collectLogbookQuantityCurrencies,
  collectLogbookQuantityCurrenciesByType,
  mergeLogbookQuantityByCurrency,
  mergeLogbookQuantityCurrencies,
  mergeLogbookQuantityUnit,
  normalizeLogbookQuantityCurrency,
} from "@/lib/captain/reports/logbook-shared";
import {
  formatLogbookFilterTotalsQuantity,
  formatLogbookTypeTotalsQuantity,
} from "@/lib/captain/reports/logbook-table-shared";

describe("normalizeLogbookQuantityCurrency", () => {
  it("accepts ISO codes and rejects CASH", () => {
    expect(normalizeLogbookQuantityCurrency(" usd ")).toBe("USD");
    expect(normalizeLogbookQuantityCurrency("CASH")).toBeNull();
  });
});

describe("collectLogbookQuantityCurrencies", () => {
  it("ignores dividends and collects cash currencies", () => {
    expect(
      collectLogbookQuantityCurrencies([
        { transactionType: "opening_balance", currency: "EUR" },
        { transactionType: "buy", currency: "USD" },
        { transactionType: "dividend", currency: "CHF" },
        { transactionType: "transfer_in", currency: "eur" },
      ]),
    ).toEqual(["EUR", "USD"]);
  });
});

describe("collectLogbookQuantityCurrenciesByType", () => {
  it("groups currencies by transaction type", () => {
    const map = collectLogbookQuantityCurrenciesByType([
      { transactionType: "buy", currency: "EUR" },
      { transactionType: "buy", currency: "USD" },
      { transactionType: "sell", currency: "EUR" },
    ]);
    expect(map.get("buy")).toEqual(["EUR", "USD"]);
    expect(map.get("sell")).toEqual(["EUR"]);
  });
});

describe("classifyLogbookQuantityUnit", () => {
  it("detects cash, shares, and mixed", () => {
    expect(
      classifyLogbookQuantityUnit([
        { transactionType: "buy", symbol: "EUR" },
        { transactionType: "opening_balance", symbol: "USD" },
      ]),
    ).toBe("cash");
    expect(
      classifyLogbookQuantityUnit([
        { transactionType: "buy", symbol: "AAPL" },
        { transactionType: "sell", symbol: "MSFT" },
      ]),
    ).toBe("shares");
    expect(
      classifyLogbookQuantityUnit([
        { transactionType: "buy", symbol: "EUR" },
        { transactionType: "buy", symbol: "AAPL" },
      ]),
    ).toBe("mixed");
    expect(
      classifyLogbookQuantityUnit([
        { transactionType: "dividend", symbol: "AAPL" },
      ]),
    ).toBe("none");
    expect(
      classifyLogbookQuantityUnit([
        { transactionType: "buy", symbol: "AAPL" },
        { transactionType: "transfer_out", symbol: "BTC" },
      ]),
    ).toBe("mixed");
    expect(
      classifyLogbookQuantityUnit([
        { transactionType: "transfer_in", symbol: "BTC" },
        { transactionType: "transfer_out", symbol: "BTC" },
      ]),
    ).toBe("bitcoin");
  });
});

describe("collectLogbookQuantityByCurrency", () => {
  it("sums signed cash qty per currency", () => {
    expect(
      collectLogbookQuantityByCurrency([
        { transactionType: "opening_balance", currency: "EUR", quantity: 1000 },
        { transactionType: "buy", currency: "USD", quantity: 200 },
        { transactionType: "transfer_out", currency: "EUR", quantity: 100 },
        { transactionType: "dividend", currency: "EUR", quantity: 50 },
      ]),
    ).toEqual([
      { currency: "EUR", quantity: 900 },
      { currency: "USD", quantity: 200 },
    ]);
  });
});

describe("canCombineLogbookQuantityTotals", () => {
  it("allows empty or single currency", () => {
    expect(canCombineLogbookQuantityTotals([])).toBe(true);
    expect(canCombineLogbookQuantityTotals(["EUR"])).toBe(true);
    expect(canCombineLogbookQuantityTotals(["EUR", "USD"])).toBe(false);
  });
});

describe("mergeLogbookQuantityCurrencies", () => {
  it("unions on add and keeps on remove", () => {
    expect(mergeLogbookQuantityCurrencies([], "EUR", 1, true)).toEqual(["EUR"]);
    expect(mergeLogbookQuantityCurrencies(["EUR"], "USD", 1, true)).toEqual([
      "EUR",
      "USD",
    ]);
    expect(
      mergeLogbookQuantityCurrencies(["EUR", "USD"], "USD", -1, true),
    ).toEqual(["EUR", "USD"]);
    expect(mergeLogbookQuantityCurrencies(["EUR"], "USD", 1, false)).toEqual([
      "EUR",
    ]);
  });
});

describe("mergeLogbookQuantityUnit", () => {
  it("promotes to mixed when cash meets shares", () => {
    expect(mergeLogbookQuantityUnit("none", "EUR", true, 1)).toBe("cash");
    expect(mergeLogbookQuantityUnit("cash", "AAPL", true, 1)).toBe("mixed");
    expect(mergeLogbookQuantityUnit("shares", "MSFT", true, 1)).toBe("shares");
    expect(mergeLogbookQuantityUnit("shares", "BTC", true, 1)).toBe("mixed");
    expect(mergeLogbookQuantityUnit("none", "BTC", true, 1)).toBe("bitcoin");
  });
});

describe("mergeLogbookQuantityByCurrency", () => {
  it("applies signed deltas per currency", () => {
    const next = mergeLogbookQuantityByCurrency(
      [{ currency: "EUR", quantity: 1000 }],
      {
        transactionType: "buy",
        currency: "USD",
        quantity: 50,
      },
      1,
    );
    expect(next).toEqual([
      { currency: "EUR", quantity: 1000 },
      { currency: "USD", quantity: 50 },
    ]);
  });
});

describe("formatLogbookFilterTotalsQuantity", () => {
  it("shows em dash for mixed cash+shares", () => {
    expect(
      formatLogbookFilterTotalsQuantity(7000, {
        quantityUnit: "mixed",
        quantityCurrencies: ["EUR"],
      }),
    ).toBe("—");
  });

  it("annotates single cash currency", () => {
    expect(
      formatLogbookFilterTotalsQuantity(1000, {
        quantityUnit: "cash",
        quantityCurrencies: ["EUR"],
        quantityByCurrency: [{ currency: "EUR", quantity: 1000 }],
      }),
    ).toBe("1.000 EUR");
  });

  it("lists multi-fiat cash separately", () => {
    expect(
      formatLogbookFilterTotalsQuantity(0, {
        quantityUnit: "cash",
        quantityCurrencies: ["EUR", "USD"],
        quantityByCurrency: [
          { currency: "EUR", quantity: 5000 },
          { currency: "USD", quantity: 2000 },
        ],
      }),
    ).toBe("5.000 EUR · 2.000 USD");
  });

  it("keeps equity share totals even with mixed quote currencies", () => {
    expect(
      formatLogbookFilterTotalsQuantity(15, {
        quantityUnit: "shares",
        quantityCurrencies: ["EUR", "USD"],
      }),
    ).toBe("15");
  });

  it("compacts bitcoin totals", () => {
    expect(
      formatLogbookFilterTotalsQuantity(2.23663479, {
        quantityUnit: "bitcoin",
      }),
    ).toBe("2,237");
  });
});

describe("formatLogbookTypeTotalsQuantity", () => {
  it("hides non-qty types and formats cash / shares", () => {
    expect(formatLogbookTypeTotalsQuantity("dividend", 100, ["EUR"])).toBe("—");
    expect(
      formatLogbookTypeTotalsQuantity(
        "buy",
        10,
        ["EUR", "USD"],
        undefined,
        "cash",
      ),
    ).toBe("—");
    expect(
      formatLogbookTypeTotalsQuantity(
        "buy",
        10,
        ["EUR", "USD"],
        undefined,
        "cash",
        [
          { currency: "EUR", quantity: 7 },
          { currency: "USD", quantity: 3 },
        ],
      ),
    ).toBe("7 EUR · 3 USD");
    expect(
      formatLogbookTypeTotalsQuantity(
        "buy",
        10,
        ["EUR", "USD"],
        undefined,
        "shares",
      ),
    ).toBe("10");
    expect(
      formatLogbookTypeTotalsQuantity("buy", 10, ["EUR"], undefined, "cash"),
    ).toBe("10 EUR");
    expect(
      formatLogbookTypeTotalsQuantity("buy", 10, ["EUR"], undefined, "mixed"),
    ).toBe("—");
    expect(
      formatLogbookTypeTotalsQuantity(
        "transfer_in",
        2.23663479,
        ["EUR"],
        undefined,
        "bitcoin",
      ),
    ).toBe("2,237");
  });
});

describe("formatLogbookNativeMoneyTotal", () => {
  it("formats a single native currency and dashes mixed totals", () => {
    expect(formatLogbookNativeMoneyTotal(12.5, ["USD"], "en-US")).toMatch(
      /\$|USD|US\$/,
    );
    expect(formatLogbookNativeMoneyTotal(12.5, ["EUR", "USD"], "en-US")).toBe(
      "—",
    );
    expect(formatLogbookNativeMoneyTotal(12.5, [], "en-US")).toBe("—");
  });
});

describe("formatLogbookSymbolTotalsQuantity", () => {
  it("annotates cash symbols", async () => {
    const { formatLogbookSymbolTotalsQuantity } = await import(
      "@/lib/captain/reports/logbook-table-shared"
    );
    expect(formatLogbookSymbolTotalsQuantity("EUR", 1500)).toBe("1.500 EUR");
    expect(formatLogbookSymbolTotalsQuantity("AAPL", 12)).toBe("12");
    expect(formatLogbookSymbolTotalsQuantity("BTC", 2.23663479)).toBe("2,237");
  });
});

describe("formatLogbookRowQuantity", () => {
  it("annotates cash rows with currency code", async () => {
    const { formatLogbookRowQuantity } = await import(
      "@/lib/captain/reports/logbook-table-shared"
    );
    expect(
      formatLogbookRowQuantity({
        transactionType: "opening_balance",
        quantity: 2500,
        symbol: "EUR",
        currency: "EUR",
      }),
    ).toBe("2.500 EUR");
    expect(
      formatLogbookRowQuantity({
        transactionType: "buy",
        quantity: 10,
        symbol: "AAPL",
        currency: "USD",
      }),
    ).toBe("10");
    expect(
      formatLogbookRowQuantity({
        transactionType: "buy",
        quantity: 100,
        symbol: "CASH",
        currency: "USD",
      }),
    ).toBe("100 USD");
    expect(
      formatLogbookRowQuantity({
        transactionType: "transfer_in",
        quantity: 2.23663479,
        symbol: "BTC",
        currency: "EUR",
      }),
    ).toBe("2,23663479");
  });
});
