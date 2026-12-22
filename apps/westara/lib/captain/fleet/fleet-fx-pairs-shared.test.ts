import { describe, expect, it } from "vitest";

import {
  collectActiveFxPairs,
  type FleetActiveFxPair,
  type FleetFxPairSource,
  formatActiveFxPairParts,
  joinFxMetaLine,
  presentActiveFxPairs,
  rankActiveFxPairs,
  resolveBtcBaseRate,
} from "@/lib/captain/fleet/fleet-fx-pairs-shared";

function row(overrides: Partial<FleetFxPairSource> = {}): FleetFxPairSource {
  return {
    symbol: "AAPL",
    assetClass: "us_equity",
    currency: "USD",
    fxRate: 0.92,
    lastPrice: 110,
    quantity: 10,
    marketValue: 1012,
    ...overrides,
  };
}

describe("resolveBtcBaseRate", () => {
  it("prefers lastPrice, then native, then market value / qty", () => {
    expect(
      resolveBtcBaseRate(
        row({
          symbol: "BTC",
          lastPrice: 97_234,
          lastPriceNative: 100_000,
          quantity: 2,
          marketValue: 194_468,
        }),
      ),
    ).toBe(97_234);
    expect(
      resolveBtcBaseRate(
        row({
          symbol: "BTC",
          lastPrice: null,
          lastPriceNative: 96_000,
          quantity: 1,
          marketValue: 96_000,
        }),
      ),
    ).toBe(96_000);
    expect(
      resolveBtcBaseRate(
        row({
          symbol: "BTC",
          lastPrice: null,
          lastPriceNative: null,
          quantity: 2,
          marketValue: 180_000,
        }),
      ),
    ).toBe(90_000);
  });

  it("returns null when no usable mark exists", () => {
    expect(
      resolveBtcBaseRate(
        row({
          symbol: "BTC",
          lastPrice: null,
          lastPriceNative: 0,
          quantity: 0,
          marketValue: 0,
        }),
      ),
    ).toBeNull();
  });
});

describe("collectActiveFxPairs", () => {
  it("returns nothing for a same-base book", () => {
    const result = collectActiveFxPairs(
      [
        row({
          symbol: "SAP",
          assetClass: "eu_equity",
          currency: "EUR",
          fxRate: 1,
          marketValue: 5000,
        }),
        row({
          symbol: "EUR",
          assetClass: "cash",
          currency: "EUR",
          fxRate: 1,
          marketValue: 1200,
        }),
      ],
      "EUR",
    );
    expect(result.pairs).toEqual([]);
    expect(result.visible).toEqual([]);
    expect(result.overflowCount).toBe(0);
  });

  it("emits BTC from last price even when currency is portfolio base", () => {
    const result = collectActiveFxPairs(
      [
        row({
          symbol: "BTC",
          assetClass: "bitcoin",
          currency: "EUR",
          fxRate: 1,
          lastPrice: 97_234.5,
          quantity: 0.5,
          marketValue: 48_617.25,
        }),
      ],
      "EUR",
    );
    expect(result.pairs).toEqual([
      {
        native: "Bitcoin BTC",
        rate: 97_234.5,
        kind: "btc",
        marketValue: 48_617.25,
      },
    ]);
    expect(result.overflowCount).toBe(0);
  });

  it("picks the largest single BTC mark even when earlier rows sum higher", () => {
    const result = collectActiveFxPairs(
      [
        row({
          symbol: "BTC",
          assetClass: "bitcoin",
          currency: "EUR",
          lastPrice: 90_000,
          marketValue: 20_000,
        }),
        row({
          symbol: "BTC",
          assetClass: "bitcoin",
          currency: "EUR",
          lastPrice: 91_000,
          marketValue: 20_000,
        }),
        row({
          symbol: "BTC",
          assetClass: "bitcoin",
          currency: "EUR",
          lastPrice: 97_250,
          marketValue: 30_000,
        }),
      ],
      "EUR",
    );
    expect(result.pairs[0]).toMatchObject({
      native: "Bitcoin BTC",
      rate: 97_250,
      marketValue: 70_000,
    });
  });

  it("merges multiple BTC wallets and keeps the largest-position mark", () => {
    const result = collectActiveFxPairs(
      [
        row({
          symbol: "BTC",
          assetClass: "bitcoin",
          currency: "EUR",
          lastPrice: 97_000,
          marketValue: 10_000,
        }),
        row({
          symbol: "BTC",
          assetClass: "bitcoin",
          currency: "EUR",
          lastPrice: 97_250,
          marketValue: 40_000,
        }),
      ],
      "EUR",
    );
    expect(result.pairs).toHaveLength(1);
    expect(result.pairs[0]).toMatchObject({
      native: "Bitcoin BTC",
      rate: 97_250,
      kind: "btc",
      marketValue: 50_000,
    });
  });

  it("keeps a Bitcoin XBT mark beside BTC and ranks both ahead of fiat", () => {
    const result = collectActiveFxPairs(
      [
        row({
          symbol: "USD",
          assetClass: "cash",
          currency: "USD",
          fxRate: 0.9115,
          marketValue: 4_000,
        }),
        row({
          symbol: "BTCB2",
          assetClass: "bitcoin",
          currency: "EUR",
          lastPrice: 1.42,
          marketValue: 80,
        }),
        row({
          symbol: "BTC",
          assetClass: "bitcoin",
          currency: "EUR",
          lastPrice: 55_370,
          marketValue: 12_000,
        }),
      ],
      "EUR",
    );
    expect(result.pairs.map((pair) => pair.native)).toEqual([
      "Bitcoin BTC",
      "Bitcoin XBT",
      "USD",
    ]);
    expect(result.visible.map((pair) => pair.native)).toEqual([
      "Bitcoin BTC",
      "Bitcoin XBT",
      "USD",
    ]);
    expect(result.overflowCount).toBe(0);
    expect(result.pairs[1]).toMatchObject({
      native: "Bitcoin XBT",
      rate: 1.42,
      kind: "xbt",
      marketValue: 80,
    });
  });

  it("dedupes fiat by currency, ranks BTC first, and caps visible pairs", () => {
    const result = collectActiveFxPairs(
      [
        row({
          symbol: "USD",
          assetClass: "cash",
          currency: "USD",
          fxRate: 0.86,
          marketValue: 2_000,
        }),
        row({
          symbol: "AAPL",
          currency: "USD",
          fxRate: 0.861,
          marketValue: 8_000,
        }),
        row({
          symbol: "SHOP",
          currency: "CAD",
          fxRate: 0.62,
          marketValue: 3_000,
        }),
        row({
          symbol: "HSBA",
          currency: "GBP",
          fxRate: 1.17,
          marketValue: 1_000,
        }),
        row({
          symbol: "BTC",
          assetClass: "bitcoin",
          currency: "EUR",
          lastPrice: 90_000,
          marketValue: 500,
        }),
      ],
      "EUR",
    );

    expect(result.pairs.map((pair) => pair.native)).toEqual([
      "Bitcoin BTC",
      "USD",
      "CAD",
      "GBP",
    ]);
    expect(result.pairs[1]).toMatchObject({
      native: "USD",
      rate: 0.861,
      marketValue: 10_000,
    });
    expect(result.visible.map((pair) => pair.native)).toEqual([
      "Bitcoin BTC",
      "USD",
      "CAD",
      "GBP",
    ]);
    expect(result.overflowCount).toBe(0);
  });

  it("skips fiat rows with a missing or invalid rate", () => {
    const result = collectActiveFxPairs(
      [
        row({ currency: "USD", fxRate: null, marketValue: 4_000 }),
        row({ currency: "CAD", fxRate: 0, marketValue: 2_000 }),
      ],
      "EUR",
    );
    expect(result.pairs).toEqual([]);
  });
});

describe("rankActiveFxPairs / presentActiveFxPairs", () => {
  const sample: FleetActiveFxPair[] = [
    { native: "CAD", rate: 0.62, kind: "fiat", marketValue: 100 },
    { native: "Bitcoin BTC", rate: 90_000, kind: "btc", marketValue: 50 },
    { native: "USD", rate: 0.86, kind: "fiat", marketValue: 200 },
  ];

  it("keeps BTC first, then Bitcoin XBT, regardless of market value", () => {
    expect(
      rankActiveFxPairs([
        ...sample,
        { native: "Bitcoin XBT", rate: 1.4, kind: "xbt", marketValue: 10 },
      ]).map((pair) => pair.native),
    ).toEqual(["Bitcoin BTC", "Bitcoin XBT", "USD", "CAD"]);
  });

  it("caps visible pairs", () => {
    expect(presentActiveFxPairs(sample, 2)).toEqual({
      visible: [
        { native: "CAD", rate: 0.62, kind: "fiat", marketValue: 100 },
        { native: "Bitcoin BTC", rate: 90_000, kind: "btc", marketValue: 50 },
      ],
      overflowCount: 1,
    });
  });
});

describe("formatActiveFxPairParts / joinFxMetaLine", () => {
  it("formats household precision", () => {
    expect(
      formatActiveFxPairParts(
        { native: "USD", rate: 0.9234, kind: "fiat", marketValue: 1 },
        "eur",
        "de-DE",
      ),
    ).toEqual({ native: "USD", base: "EUR", rateLabel: "0,9234" });
    expect(
      formatActiveFxPairParts(
        { native: "Bitcoin BTC", rate: 97_234.5, kind: "btc", marketValue: 1 },
        "EUR",
        "de-DE",
      ),
    ).toEqual({ native: "Bitcoin BTC", base: "EUR", rateLabel: "97.234,50" });
  });

  it("keeps the captain coin names as written (no upper-casing)", () => {
    expect(
      formatActiveFxPairParts(
        { native: "Bitcoin XBT", rate: 204.8, kind: "xbt", marketValue: 1 },
        "eur",
        "de-DE",
      ),
    ).toEqual({ native: "Bitcoin XBT", base: "EUR", rateLabel: "204,80" });
  });

  it("joins visible lines and optional overflow", () => {
    expect(
      joinFxMetaLine(["1 BTC = 90.000 EUR", "1 USD = 0,8600 EUR"], "+1"),
    ).toBe("1 BTC = 90.000 EUR · 1 USD = 0,8600 EUR · +1");
    expect(joinFxMetaLine(["1 USD = 0,8600 EUR"])).toBe("1 USD = 0,8600 EUR");
  });
});
