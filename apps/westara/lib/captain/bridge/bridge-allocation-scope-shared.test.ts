import { describe, expect, it } from "vitest";

import {
  bridgeAllocationGlance,
  buildInvestedBridgeAllocationHoldings,
  investedBridgeAllocationSlices,
} from "@/lib/captain/bridge/bridge-allocation-scope-shared";
import type { BridgeAllocationHoldingSource } from "@/lib/captain/bridge/bridge-shared";
import { historicalFxKey } from "@/lib/captain/fx/fx-shared";

describe("bridgeAllocationGlance", () => {
  const rows = [
    { assetClass: "etf", marketValue: 18_000, symbol: "EUNL" },
    { assetClass: "us_equity", marketValue: 6_000, symbol: "ALV" },
    { assetClass: "eu_equity", marketValue: 4_000, symbol: "SAP" },
    { assetClass: "bitcoin", marketValue: 500, symbol: "BTC" },
    { assetClass: "cash", marketValue: 12_000, symbol: "EUR" },
    { assetClass: "cash", marketValue: 800, symbol: "USD" },
    { assetClass: "us_equity", marketValue: 0, symbol: "DEAD" },
  ];

  it("counts Klassen before the donut fold, and fiat accounts as one position", () => {
    expect(
      bridgeAllocationGlance(rows, {
        illiquidNet: 40_000,
        illiquidContributing: 1,
        receivableNet: 2_000,
      }),
    ).toEqual({ classCount: 6, positionCount: 5 });
  });

  it("keeps a class that the chart would fold under 3%", () => {
    expect(bridgeAllocationGlance(rows).classCount).toBe(4);
  });

  it("drops cash, Sachwerte, and loans given on the Anlagen book", () => {
    expect(
      bridgeAllocationGlance(rows, {
        invested: true,
        illiquidNet: 40_000,
        illiquidContributing: 1,
        receivableNet: 2_000,
      }),
    ).toEqual({ classCount: 3, positionCount: 4 });
  });

  it("counts a gold ETC as its own class and leaves a world ETF", () => {
    expect(
      bridgeAllocationGlance([
        {
          assetClass: "etf",
          marketValue: 18_000,
          symbol: "EUNL",
          name: "iShares Core MSCI World",
          instrumentIsin: "IE00B4L5Y983",
        },
        {
          assetClass: "eu_equity",
          marketValue: 4_000,
          symbol: "4GLD",
          name: "Xetra-Gold",
          instrumentIsin: "DE000A0S9GB0",
        },
      ]),
    ).toEqual({ classCount: 2, positionCount: 2 });
  });

  it("ignores a Sachwert with no net", () => {
    expect(
      bridgeAllocationGlance([], {
        illiquidNet: 0,
        illiquidContributing: 2,
      }),
    ).toEqual({ classCount: 0, positionCount: 0 });
  });
});

describe("investedBridgeAllocationSlices", () => {
  it("drops cash and Sachwerte and weights the rest on the invested sleeve", () => {
    const slices = investedBridgeAllocationSlices(
      [
        {
          key: "cash:EUR",
          label: "EUR",
          value: 20,
          pct: 10,
          fill: "#111",
        },
        {
          key: "us_equity",
          label: "US",
          value: 50,
          pct: 25,
          fill: "#222",
        },
        {
          key: "bitcoin",
          label: "BTC",
          value: 30,
          pct: 15,
          fill: "#333",
        },
        {
          key: "illiquid",
          label: "Sachwerte",
          value: 100,
          pct: 50,
          fill: "#444",
        },
      ],
      80,
    );

    expect(slices.map((slice) => slice.key)).toEqual(["us_equity", "bitcoin"]);
    expect(slices[0]?.pct).toBeCloseTo(62.5, 5);
    expect(slices[1]?.pct).toBeCloseTo(37.5, 5);
  });

  it("returns nothing when the invested sleeve is empty", () => {
    expect(
      investedBridgeAllocationSlices(
        [
          {
            key: "cash:EUR",
            label: "EUR",
            value: 20,
            pct: 100,
            fill: "#111",
          },
        ],
        0,
      ),
    ).toEqual([]);
  });
});

describe("buildInvestedBridgeAllocationHoldings", () => {
  it("omits cash before the top-N cap and weights on the invested sleeve", () => {
    const equities: BridgeAllocationHoldingSource[] = [
      80, 70, 60, 50, 40, 30, 20, 10,
    ].map((value, index) => ({
      id: `eq-${index}`,
      accountId: "depot",
      symbol: `E${index}`,
      name: `Equity ${index}`,
      assetClass: "us_equity",
      marketValue: value,
    }));
    const rows = buildInvestedBridgeAllocationHoldings(
      [
        ...equities,
        {
          id: "cash",
          accountId: "giro",
          symbol: "EUR",
          name: null,
          assetClass: "cash",
          marketValue: 500,
          currency: "EUR",
        },
      ],
      360,
    );

    expect(rows.some((row) => row.kind === "cash")).toBe(false);
    expect(rows.find((row) => row.kind === "holding")?.symbol).toBe("E0");
    expect(rows.find((row) => row.kind === "holding")?.pct).toBeCloseTo(
      (80 / 360) * 100,
      5,
    );
    expect(rows.find((row) => row.kind === "other")?.value).toBe(10);
    expect(rows.find((row) => row.symbol === "E6")).toBeDefined();
  });

  it("forwards display-currency FX into the invested book", () => {
    const start = Date.parse("2026-09-09T00:00:00.000Z");
    const dates = Array.from({ length: 31 }, (_, i) =>
      new Date(start + i * 86_400_000).toISOString().slice(0, 10),
    );
    const closes = dates.map((_, i) => (i === 0 ? 100 : 110));
    const rows = buildInvestedBridgeAllocationHoldings(
      [
        {
          id: "usd",
          accountId: "a",
          symbol: "MSTR",
          name: "Strategy",
          assetClass: "us_equity",
          marketValue: 60,
          quoteCurrency: "USD",
          sparklineCloses: closes,
          sparklineDates: dates,
        },
      ],
      60,
      {
        displayCurrency: "EUR",
        fxToDisplay: new Map([
          [historicalFxKey("USD", "EUR", dates[0] ?? ""), 0.9],
          [historicalFxKey("USD", "EUR", dates[30] ?? ""), 0.8],
        ]),
      },
    );
    expect(rows[0]?.change30dPct).toBeCloseTo(((88 - 90) / 90) * 100, 5);
  });
});

describe("bridgeAllocationGlance: fiat is one position and one class", () => {
  it("folds every giro, currency, and overdraft into Fiat Geld", () => {
    expect(
      bridgeAllocationGlance([
        { assetClass: "us_equity", marketValue: 1_000, symbol: "AMZN" },
        { assetClass: "bitcoin", marketValue: 500, symbol: "BTC" },
        {
          assetClass: "cash",
          marketValue: 12_000,
          symbol: "EUR",
          accountType: "bank_cash",
        },
        {
          assetClass: "cash",
          marketValue: 800,
          symbol: "EUR",
          accountType: "bank_cash",
        },
        {
          assetClass: "cash",
          marketValue: 400,
          symbol: "USD",
          accountType: "bank_cash",
        },
        {
          assetClass: "cash",
          marketValue: -70,
          symbol: "EUR",
          accountType: "bank_cash",
        },
      ]),
    ).toEqual({ classCount: 3, positionCount: 3 });
  });
});

describe("bridgeAllocationGlance: negative cash (Bargeld S1)", () => {
  it("keeps overspent cash as a class; invested still drops it", () => {
    const rows = [
      { assetClass: "us_equity", marketValue: 87.06, symbol: "AAPL" },
      { assetClass: "cash", marketValue: -70, symbol: "EUR" },
    ];
    expect(bridgeAllocationGlance(rows)).toEqual({
      classCount: 2,
      positionCount: 2,
    });
    expect(bridgeAllocationGlance(rows, { invested: true })).toEqual({
      classCount: 1,
      positionCount: 1,
    });
  });
});

describe("credit card rows (asset class other) are no asset slice (PR #69)", () => {
  it("a negative 'other' card row adds no class and no position", () => {
    const glance = bridgeAllocationGlance([
      { assetClass: "us_equity", symbol: "AAPL", marketValue: 1000 },
      { assetClass: "other", symbol: "CARD", marketValue: -686.95 },
    ]);
    expect(glance).toEqual({ classCount: 1, positionCount: 1 });
  });
});
