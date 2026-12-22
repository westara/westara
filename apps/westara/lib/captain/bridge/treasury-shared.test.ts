import { describe, expect, it } from "vitest";

import {
  addTreasuryHoldingValue,
  captainCoinTicker,
  cfdBookTicker,
  classifyTreasuryBucket,
  collectCashCurrencies,
  computeTreasuryBreakdown,
  displayCfdBookSymbol,
  formatCashOnHandLabel,
  formatCashTreasuryLabel,
  formatCashTreasuryLabelCompact,
  isBtcCfdSymbol,
  isBtcSymbol,
  isCfdBookSymbol,
  normalizeIsoCurrencyCode,
  resolveCashCurrencyCode,
  resolveTreasuryCashAsOfDate,
  withCashCurrencyFallback,
} from "@/lib/captain/bridge/treasury-shared";

describe("computeTreasuryBreakdown", () => {
  it("splits cash, BTC, and equities from holdings", () => {
    const breakdown = computeTreasuryBreakdown([
      {
        symbol: "EUR",
        assetClass: "cash",
        marketValue: 5000,
        lastPurchaseDate: "2026-03-15",
      },
      { symbol: "BTC", assetClass: "bitcoin", marketValue: 30000 },
      { symbol: "AAPL", assetClass: "us_equity", marketValue: 15000 },
      { symbol: "ETH", assetClass: "bitcoin", marketValue: 5000 },
      { symbol: "BTC.CFD", assetClass: "bitcoin", marketValue: 2000 },
    ]);

    expect(breakdown.totalAum).toBe(57000);
    expect(breakdown.cashValue).toBe(5000);
    expect(breakdown.btcValue).toBe(32000);
    expect(breakdown.equitiesValue).toBe(20000);
    expect(breakdown.cashPct).toBe(8.8);
    expect(breakdown.btcPct).toBe(56.1);
    expect(breakdown.equitiesPct).toBe(35.1);
    expect(breakdown.xbtValue).toBe(0);
    expect(breakdown.xbtPct).toBe(0);
    expect(
      Math.round(
        (breakdown.cashPct + breakdown.btcPct + breakdown.equitiesPct) * 10,
      ),
    ).toBe(1000);
    expect(breakdown.cashCurrencies).toEqual(["EUR"]);
    expect(breakdown.cashAsOfDate).toBe("2026-03-15");
  });

  it("keeps credit-card EUR out of cash and securities (debt sleeve)", () => {
    const breakdown = computeTreasuryBreakdown([
      {
        symbol: "EUR",
        assetClass: "cash",
        marketValue: 1000,
        currency: "EUR",
      },
      {
        symbol: "EUR",
        assetClass: "other",
        accountType: "credit_card",
        marketValue: -686.95,
        currency: "EUR",
      },
    ]);
    expect(breakdown.cashValue).toBe(1000);
    expect(breakdown.debtValue).toBe(-686.95);
    expect(breakdown.equitiesValue).toBe(0);
    expect(breakdown.btcValue).toBe(0);
    expect(breakdown.totalAum).toBeCloseTo(313.05);
  });

  it("keeps non-card other holdings in securities (not debt)", () => {
    const breakdown = computeTreasuryBreakdown([
      {
        symbol: "EUR",
        assetClass: "cash",
        marketValue: 1000,
        currency: "EUR",
      },
      {
        symbol: "XAUEUR",
        assetClass: "other",
        accountType: "brokerage",
        marketValue: 5000,
        currency: "EUR",
      },
    ]);
    expect(breakdown.cashValue).toBe(1000);
    expect(breakdown.debtValue).toBe(0);
    expect(breakdown.equitiesValue).toBe(5000);
    expect(breakdown.btcValue).toBe(0);
    expect(breakdown.totalAum).toBe(6000);
  });

  it("collects multiple cash currencies sorted", () => {
    const breakdown = computeTreasuryBreakdown([
      { symbol: "USD", assetClass: "cash", currency: "USD", marketValue: 1000 },
      { symbol: "EUR", assetClass: "cash", currency: "EUR", marketValue: 2000 },
      { symbol: "CASH", assetClass: "cash", currency: "CHF", marketValue: 500 },
    ]);
    expect(breakdown.cashCurrencies).toEqual(["CHF", "EUR", "USD"]);
    expect(breakdown.cashAsOfDate).toBeNull();
  });

  it("books BTCB2 on its own sleeve and leaves the XBT ticker on Bitcoin", () => {
    const breakdown = computeTreasuryBreakdown([
      { symbol: "BTC", assetClass: "bitcoin", marketValue: 80_000 },
      { symbol: "XBT", assetClass: "bitcoin", marketValue: 1_000 },
      { symbol: "BTCB2", assetClass: "bitcoin", marketValue: 300 },
      { symbol: "AAPL", assetClass: "us_equity", marketValue: 18_700 },
    ]);
    expect(breakdown.btcValue).toBe(81_000);
    expect(breakdown.xbtValue).toBe(300);
    expect(breakdown.equitiesValue).toBe(18_700);
    expect(breakdown.xbtPct).toBeGreaterThan(0);
    expect(
      breakdown.cashPct +
        breakdown.btcPct +
        breakdown.xbtPct +
        breakdown.equitiesPct,
    ).toBeCloseTo(100, 5);
  });
});

describe("captainCoinTicker", () => {
  it("shows BLAKE2b as XBT and SHA-256 aliases as BTC, so the coins never share a ticker", () => {
    expect(captainCoinTicker("BTCB2")).toBe("XBT");
    expect(captainCoinTicker(" btcb2 ")).toBe("XBT");
    expect(captainCoinTicker("BTC")).toBe("BTC");
    expect(captainCoinTicker("XBT")).toBe("BTC");
    expect(captainCoinTicker("BITCOIN")).toBe("BTC");
  });

  it("leaves other tickers and CFD books as before", () => {
    expect(captainCoinTicker("MSTR")).toBe("MSTR");
    expect(captainCoinTicker("ETH.CFD")).toBe("ETH");
    expect(captainCoinTicker("BTC.CFD")).toBe("BTC");
  });
});

describe("isBtcSymbol", () => {
  it("treats eToro Bitcoin CFD book tickers as BTC holdings", () => {
    expect(isBtcSymbol("BTC")).toBe(true);
    expect(isBtcCfdSymbol("BTC.CFD")).toBe(true);
    expect(isBtcSymbol("btc.cfd")).toBe(true);
    expect(isBtcSymbol("ETH")).toBe(false);
    expect(isBtcSymbol("ETH.CFD")).toBe(false);
    expect(isCfdBookSymbol("ETH.CFD")).toBe(true);
    expect(displayCfdBookSymbol("BTC.CFD")).toBe("BTC");
    expect(displayCfdBookSymbol("ETH.CFD")).toBe("ETH");
    expect(cfdBookTicker("ETH")).toBe("ETH.CFD");
    expect(cfdBookTicker("ETH.CFD")).toBe("ETH.CFD");
    expect(cfdBookTicker("BTC")).toBe("BTC.CFD");
  });
});

describe("resolveTreasuryCashAsOfDate", () => {
  it("returns max cash activity date (from Fleet lastPurchaseDate for cash rows)", () => {
    expect(
      resolveTreasuryCashAsOfDate([
        {
          assetClass: "cash",
          lastPurchaseDate: "2026-01-10",
        },
        {
          assetClass: "cash",
          // Bank-import / cash snapshot opening_balance as-of
          lastPurchaseDate: "2026-03-31",
        },
        {
          assetClass: "us_equity",
          lastPurchaseDate: "2026-12-01",
        },
      ]),
    ).toBe("2026-03-31");
  });

  it("returns null when cash rows have no activity date", () => {
    expect(
      resolveTreasuryCashAsOfDate([
        { assetClass: "cash", lastPurchaseDate: null },
        { assetClass: "us_equity", lastPurchaseDate: "2026-01-01" },
      ]),
    ).toBeNull();
  });
});

describe("resolveCashCurrencyCode", () => {
  it("prefers holding currency over symbol", () => {
    expect(resolveCashCurrencyCode({ symbol: "CASH", currency: "USD" })).toBe(
      "USD",
    );
  });

  it("falls back to known cash symbols", () => {
    expect(resolveCashCurrencyCode({ symbol: "eur" })).toBe("EUR");
    expect(resolveCashCurrencyCode({ symbol: "CASH" })).toBeNull();
  });

  it("ignores generic CASH currency token", () => {
    expect(
      resolveCashCurrencyCode({ symbol: "N26", currency: "CASH" }),
    ).toBeNull();
  });
});

describe("collectCashCurrencies", () => {
  it("skips zero-value and non-cash rows", () => {
    expect(
      collectCashCurrencies([
        { symbol: "EUR", assetClass: "cash", marketValue: 0 },
        {
          symbol: "AAPL",
          assetClass: "us_equity",
          currency: "USD",
          marketValue: 10,
        },
        { symbol: "USD", assetClass: "cash", marketValue: 100 },
      ]),
    ).toEqual(["USD"]);
  });
});

describe("formatCashTreasuryLabel", () => {
  it("uses currency code when single", () => {
    expect(formatCashTreasuryLabel(["EUR"])).toBe("EUR");
  });

  it("lists currencies with generic prefix when mixed", () => {
    expect(formatCashTreasuryLabel(["EUR", "USD"], "Bargeld")).toBe(
      "Bargeld · EUR, USD",
    );
  });

  it("falls back to generic when empty", () => {
    expect(formatCashTreasuryLabel([], "Cash")).toBe("Cash");
  });

  it("summarizes when more than four currencies", () => {
    expect(
      formatCashTreasuryLabel(["AUD", "CAD", "CHF", "EUR", "USD"], "Cash"),
    ).toBe("Cash (5)");
  });
});

describe("formatCashTreasuryLabelCompact", () => {
  it("uses currency code when single", () => {
    expect(formatCashTreasuryLabelCompact(["USD"], "Cash")).toBe("USD");
  });

  it("stays generic when mixed or empty", () => {
    expect(formatCashTreasuryLabelCompact(["EUR", "USD"], "Bargeld")).toBe(
      "Bargeld",
    );
    expect(formatCashTreasuryLabelCompact([], "Cash")).toBe("Cash");
  });
});

describe("formatCashOnHandLabel", () => {
  it("annotates single currency in parentheses", () => {
    expect(formatCashOnHandLabel(["EUR"], "Cash on hand")).toBe(
      "Cash on hand (EUR)",
    );
  });

  it("lists mixed currencies", () => {
    expect(formatCashOnHandLabel(["EUR", "USD"], "Bargeld zur Hand")).toBe(
      "Bargeld zur Hand · EUR, USD",
    );
  });
});

describe("normalizeIsoCurrencyCode", () => {
  it("accepts 3-letter codes and rejects CASH", () => {
    expect(normalizeIsoCurrencyCode(" eur ")).toBe("EUR");
    expect(normalizeIsoCurrencyCode("CASH")).toBeNull();
    expect(normalizeIsoCurrencyCode("US")).toBeNull();
  });
});

describe("withCashCurrencyFallback", () => {
  it("falls back to base when cash exists without codes", () => {
    expect(withCashCurrencyFallback([], 1_000, "EUR")).toEqual(["EUR"]);
    expect(withCashCurrencyFallback(["USD"], 1_000, "EUR")).toEqual(["USD"]);
    expect(withCashCurrencyFallback([], 0, "EUR")).toEqual([]);
  });
});

describe("computeTreasuryBreakdown baseCurrency fallback", () => {
  it("labels generic CASH via portfolio base", () => {
    const breakdown = computeTreasuryBreakdown(
      [{ symbol: "CASH", assetClass: "cash", marketValue: 2_500 }],
      2_500,
      { baseCurrency: "EUR" },
    );
    expect(breakdown.cashCurrencies).toEqual(["EUR"]);
  });
});

describe("classifyTreasuryBucket", () => {
  it("classifies cash, BTC, and residual equities", () => {
    expect(
      classifyTreasuryBucket({
        symbol: "EUR",
        assetClass: "cash",
        marketValue: 1,
      }),
    ).toBe("cash");
    expect(
      classifyTreasuryBucket({
        symbol: "BTC",
        assetClass: "bitcoin",
        marketValue: 1,
      }),
    ).toBe("btc");
    expect(
      classifyTreasuryBucket({
        symbol: "ETH",
        assetClass: "bitcoin",
        marketValue: 1,
      }),
    ).toBe("equities");
    expect(
      classifyTreasuryBucket({
        symbol: "ETH",
        assetClass: "other",
        marketValue: 1,
      }),
    ).toBe("equities");
    expect(
      classifyTreasuryBucket({
        symbol: "EUR",
        assetClass: "other",
        accountType: "credit_card",
        marketValue: -686.95,
      }),
    ).toBe("debt");
    expect(
      classifyTreasuryBucket({
        symbol: "XAUEUR",
        assetClass: "other",
        accountType: "brokerage",
        marketValue: 5000,
      }),
    ).toBe("equities");
    expect(
      classifyTreasuryBucket({
        symbol: "BTC",
        assetClass: "us_equity",
        marketValue: 1,
      }),
    ).toBe("btc");
    expect(
      classifyTreasuryBucket({
        symbol: "XBT",
        assetClass: "bitcoin",
        marketValue: 1,
      }),
    ).toBe("btc");
    expect(
      classifyTreasuryBucket({
        symbol: "BTCB2",
        assetClass: "bitcoin",
        marketValue: 1,
      }),
    ).toBe("xbt");
    expect(
      classifyTreasuryBucket({
        symbol: "BIP110",
        assetClass: "equity",
        marketValue: 1,
      }),
    ).toBe("xbt");
  });
});

describe("addTreasuryHoldingValue", () => {
  it("accumulates per bucket", () => {
    const totals = {
      cashValue: 0,
      btcValue: 0,
      xbtValue: 0,
      equitiesValue: 0,
      debtValue: 0,
    };
    addTreasuryHoldingValue(totals, {
      symbol: "EUR",
      assetClass: "cash",
      marketValue: 100,
    });
    addTreasuryHoldingValue(totals, {
      symbol: "ETH",
      assetClass: "bitcoin",
      marketValue: 50,
    });
    addTreasuryHoldingValue(totals, {
      symbol: "BTCB2",
      assetClass: "bitcoin",
      marketValue: 30,
    });
    expect(totals).toEqual({
      cashValue: 100,
      btcValue: 0,
      xbtValue: 30,
      equitiesValue: 50,
      debtValue: 0,
    });
  });
});
