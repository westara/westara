import { describe, expect, it } from "vitest";
import {
  type BridgeMover,
  type BridgeMoverSourceRow,
  buildBridgeAllocationHoldings,
  buildBridgeDayDriverHref,
  buildBridgeDayDrivers,
  buildBridgeMoverHref,
  buildBridgeTopMovers,
  buildBridgeTradableMovers,
  dayChangePctFromPriorAum,
  estimateMoverContribution,
  isBridgeCashHolding,
  parseBridgeAllocationViewMode,
  quotedBridgeDayChange,
  resolveBridgeDayChange,
  resolveBridgeDayDriverItems,
  resolveQuotedBridgeDayChange,
} from "@/lib/captain/bridge/bridge-shared";
import { historicalFxKey } from "@/lib/captain/fx/fx-shared";

describe("isBridgeCashHolding", () => {
  it("treats cash asset class as cash", () => {
    expect(isBridgeCashHolding({ symbol: "N26", assetClass: "cash" })).toBe(
      true,
    );
  });

  it("treats logbook cash symbols as cash regardless of asset class", () => {
    expect(isBridgeCashHolding({ symbol: "EUR", assetClass: "other" })).toBe(
      true,
    );
    expect(
      isBridgeCashHolding({ symbol: "usd", assetClass: "us_equity" }),
    ).toBe(true);
  });

  it("keeps tradable holdings eligible for movers", () => {
    expect(
      isBridgeCashHolding({ symbol: "AAPL", assetClass: "us_equity" }),
    ).toBe(false);
    expect(isBridgeCashHolding({ symbol: "BTC", assetClass: "bitcoin" })).toBe(
      false,
    );
  });

  it("excludes credit_card EUR from cash (S1)", () => {
    expect(
      isBridgeCashHolding({
        symbol: "EUR",
        assetClass: "other",
        accountType: "credit_card",
      }),
    ).toBe(false);
    expect(
      isBridgeCashHolding({
        symbol: "EUR",
        assetClass: "cash",
        accountType: "credit_card",
      }),
    ).toBe(false);
  });
});

function sourceRow(
  overrides: Partial<BridgeMoverSourceRow> & Pick<BridgeMoverSourceRow, "id">,
): BridgeMoverSourceRow {
  return {
    accountId: "acct-1",
    symbol: "AAPL",
    name: "Apple",
    assetClass: "us_equity",
    changePct: 1,
    momentumScore: 60,
    marketValue: 1_000,
    ...overrides,
  };
}

describe("buildBridgeTopMovers", () => {
  it("rolls up BTC and excludes cash from movers", () => {
    const movers = buildBridgeTopMovers(
      [
        sourceRow({
          id: "btc-1",
          symbol: "BTC",
          assetClass: "bitcoin",
          changePct: -2.5,
          momentumScore: 80,
          marketValue: 20_000,
        }),
        sourceRow({
          id: "btc-2",
          accountId: "acct-2",
          symbol: "BTC",
          assetClass: "bitcoin",
          changePct: -2.5,
          momentumScore: 40,
          marketValue: 10_000,
        }),
        sourceRow({
          id: "cash-eur",
          symbol: "EUR",
          assetClass: "cash",
          changePct: 0,
          momentumScore: null,
          marketValue: 5_000,
        }),
        sourceRow({
          id: "cash-usd",
          accountId: "acct-2",
          symbol: "USD",
          assetClass: "cash",
          changePct: 0,
          momentumScore: null,
          marketValue: 3_000,
        }),
        sourceRow({
          id: "eq-1",
          symbol: "NVDA",
          changePct: 4.2,
          marketValue: 12_000,
        }),
      ],
      { limit: 8 },
    );

    expect(movers.map((mover) => mover.symbol)).toEqual(["BTC", "NVDA"]);
    expect(movers[0]).toMatchObject({
      id: "rollup:btc",
      fleetView: "btc",
      marketValue: 30_000,
      changePct: -2.5,
    });
    expect(movers[0]?.momentumScore).toBeCloseTo(66.67, 1);
    expect(movers.some((mover) => mover.symbol === "Cash")).toBe(false);
  });

  it("reserves BTC rollup before filling equity movers", () => {
    const movers = buildBridgeTopMovers(
      [
        sourceRow({
          id: "btc-1",
          symbol: "BTC",
          assetClass: "bitcoin",
          changePct: 1,
          marketValue: 1_000,
        }),
        sourceRow({
          id: "cash-eur",
          symbol: "EUR",
          assetClass: "cash",
          marketValue: 500,
        }),
        ...Array.from({ length: 10 }, (_, index) =>
          sourceRow({
            id: `eq-${index}`,
            symbol: `EQ${index}`,
            changePct: index + 1,
            marketValue: 100,
          }),
        ),
      ],
      { limit: 8 },
    );

    expect(movers).toHaveLength(8);
    expect(movers[0]?.symbol).toBe("BTC");
    expect(movers.some((mover) => mover.symbol === "Cash")).toBe(false);
    expect(movers.slice(1).map((mover) => mover.symbol)).toEqual([
      "EQ9",
      "EQ8",
      "EQ7",
      "EQ6",
      "EQ5",
      "EQ4",
      "EQ3",
    ]);
  });
});

describe("buildBridgeMoverHref", () => {
  it("links rolled-up treasury rows to segmented fleet views", () => {
    expect(
      buildBridgeMoverHref({
        id: "rollup:btc",
        symbol: "BTC",
        name: "Bitcoin",
        changePct: 1,
        momentumScore: 50,
        marketValue: 1,
        fleetView: "btc",
      }),
    ).toBe("/fleet?view=btc");
    expect(
      buildBridgeMoverHref({
        id: "rollup:cash",
        symbol: "Cash",
        name: "Treasury cash",
        changePct: 0,
        momentumScore: null,
        marketValue: 1,
        fleetView: "cash",
      }),
    ).toBe("/fleet?view=cash");
  });

  it("keeps account-scoped equity links", () => {
    expect(
      buildBridgeMoverHref({
        id: "eq-1",
        accountId: "acct-1",
        symbol: "AAPL",
        name: "Apple",
        changePct: 2,
        momentumScore: 70,
        marketValue: 1,
      }),
    ).toBe("/fleet?highlight=AAPL&accountId=acct-1");
  });
});

describe("resolveBridgeDayDriverItems", () => {
  it("rebuilds sheet links when a cached payload has no items", () => {
    expect(
      resolveBridgeDayDriverItems({
        symbols: ["CLSK", "BTC"],
        items: [],
        href: "/fleet",
      }),
    ).toEqual([
      { symbol: "CLSK", href: "/fleet?highlight=CLSK" },
      { symbol: "BTC", href: "/fleet?highlight=BTC" },
    ]);
  });

  it("does not reuse a stale ?view=btc href for a lone BTC driver", () => {
    expect(
      resolveBridgeDayDriverItems({
        symbols: ["BTC"],
        items: [],
        href: "/fleet?view=btc",
      }),
    ).toEqual([{ symbol: "BTC", href: "/fleet?highlight=BTC" }]);
  });
});

describe("buildBridgeDayDriverHref", () => {
  it("opens the Holdings sheet even for rolled-up BTC", () => {
    expect(
      buildBridgeDayDriverHref({
        symbol: "BTC",
      }),
    ).toBe("/fleet?highlight=BTC");
    expect(
      buildBridgeDayDriverHref({
        symbol: "CLSK",
        accountId: "acct-1",
      }),
    ).toBe("/fleet?highlight=CLSK&accountId=acct-1");
    expect(
      buildBridgeDayDriverHref({
        symbol: "aapl",
        accountId: "acct-2",
      }),
    ).toBe("/fleet?highlight=AAPL&accountId=acct-2");
  });
});

function mover(
  overrides: Partial<BridgeMover> & Pick<BridgeMover, "id" | "symbol">,
): BridgeMover {
  return {
    name: null,
    changePct: 1,
    momentumScore: 50,
    marketValue: 10_000,
    ...overrides,
  };
}

describe("estimateMoverContribution", () => {
  it("backs out prior mark so Δ is MV × r / (1+r)", () => {
    // MV 11_000 after +10% → prior 10_000 → Δ +1_000
    expect(
      estimateMoverContribution({ marketValue: 11_000, changePct: 10 }),
    ).toBeCloseTo(1_000, 6);
    // MV 9_000 after −10% → prior 10_000 → Δ −1_000
    expect(
      estimateMoverContribution({ marketValue: 9_000, changePct: -10 }),
    ).toBeCloseTo(-1_000, 6);
  });

  it("returns 0 for flat or invalid marks", () => {
    expect(
      estimateMoverContribution({ marketValue: 10_000, changePct: 0 }),
    ).toBe(0);
    expect(estimateMoverContribution({ marketValue: 0, changePct: 5 })).toBe(0);
  });

  it("floors wipeouts at −MV when day return is ≤ −100%", () => {
    expect(
      estimateMoverContribution({ marketValue: 500, changePct: -100 }),
    ).toBe(-500);
  });
});

describe("resolveBridgeDayChange", () => {
  it("uses mark-to-market, not AUM-vs-yesterday snapshot jumps", () => {
    // Live book: BKNG +1.2% on 28.5k and DN3 −4.4% on 12k — a few hundred €.
    // Snapshot AUM jumped +123k (+39%) from cash AIS / new lots — not a market day.
    const resolved = resolveBridgeDayChange({
      totalAum: 439_500,
      movers: [
        mover({
          id: "bkng",
          symbol: "BKNG",
          marketValue: 28_500,
          changePct: 1.2151,
        }),
        mover({
          id: "dn3",
          symbol: "DN3",
          marketValue: 12_000,
          changePct: -4.3685,
        }),
      ],
    });
    expect(resolved.dayChange).toBeGreaterThan(-600);
    expect(resolved.dayChange).toBeLessThan(400);
    expect(Math.abs(resolved.dayChangePct)).toBeLessThan(0.2);
  });

  it("returns the prior-AUM percent so +€1k on €11k is +10%", () => {
    expect(dayChangePctFromPriorAum(1_000, 11_000)).toBeCloseTo(10, 6);
    const resolved = resolveBridgeDayChange({
      totalAum: 11_000,
      movers: [
        mover({ id: "a", symbol: "SAP", changePct: 10, marketValue: 11_000 }),
      ],
    });
    expect(resolved.dayChange).toBeCloseTo(1_000, 6);
    expect(resolved.dayChangePct).toBeCloseTo(10, 6);
  });

  it("is 0 when marks are flat even if AUM grew from cash", () => {
    const resolved = resolveBridgeDayChange({
      totalAum: 495_000,
      movers: [
        mover({
          id: "amzn",
          symbol: "AMZN",
          changePct: 0,
          marketValue: 69_440,
        }),
      ],
    });
    expect(resolved.dayChange).toBe(0);
    expect(resolved.dayChangePct).toBe(0);
  });
});

describe("resolveQuotedBridgeDayChange", () => {
  it("returns null when there are no tradable quotes", () => {
    expect(
      resolveQuotedBridgeDayChange({ totalAum: 3_598.07, movers: [] }),
    ).toBeNull();
  });

  it("returns null when movers have no positive market value", () => {
    expect(
      resolveQuotedBridgeDayChange({
        totalAum: 3_598.07,
        movers: [
          mover({
            id: "cash",
            symbol: "EUR",
            changePct: 0,
            marketValue: 0,
          }),
        ],
      }),
    ).toBeNull();
  });

  it("keeps a quoted flat day as 0 / 0%", () => {
    expect(
      resolveQuotedBridgeDayChange({
        totalAum: 100_000,
        movers: [
          mover({
            id: "sap",
            symbol: "SAP",
            changePct: 0,
            marketValue: 40_000,
          }),
        ],
      }),
    ).toEqual({ dayChange: 0, dayChangePct: 0 });
  });
});

describe("quotedBridgeDayChange", () => {
  it("is null when Tag is missing", () => {
    expect(quotedBridgeDayChange(null, null)).toBeNull();
    expect(quotedBridgeDayChange(0, null)).toBeNull();
    expect(quotedBridgeDayChange(null, 0)).toBeNull();
  });

  it("returns a quoted flat day", () => {
    expect(quotedBridgeDayChange(0, 0)).toEqual({
      dayChange: 0,
      dayChangePct: 0,
    });
  });
});

describe("buildBridgeDayDrivers", () => {
  it("returns null when the day change is below the noise floor", () => {
    expect(
      buildBridgeDayDrivers(
        [mover({ id: "a", symbol: "NVDA", changePct: 5, marketValue: 50_000 })],
        { totalAum: 200_000, dayChange: 10 },
      ),
    ).toBeNull();
  });

  it("ranks by absolute euro contribution not percent", () => {
    const drivers = buildBridgeDayDrivers(
      [
        mover({
          id: "micro",
          symbol: "TINY",
          changePct: 8,
          marketValue: 1_000,
        }),
        mover({
          id: "core",
          symbol: "NVDA",
          changePct: 1.5,
          marketValue: 80_000,
        }),
        mover({
          id: "btc",
          symbol: "BTC",
          changePct: -1,
          marketValue: 40_000,
          fleetView: "btc",
        }),
      ],
      { totalAum: 200_000, dayChange: 1_200 },
    );

    // NVDA €1,200 with the day · BTC −€400 against it · TINY below floor.
    // Opposite-sign names must not headline a green Tag.
    expect(drivers?.symbols).toEqual(["NVDA"]);
    expect(drivers?.items).toEqual([
      { symbol: "NVDA", href: "/fleet?highlight=NVDA" },
    ]);
    expect(drivers?.href).toBe("/fleet?highlight=NVDA");
  });

  it("deep-links a single driver into Fleet with highlight", () => {
    const drivers = buildBridgeDayDrivers(
      [
        mover({
          id: "eq-1",
          accountId: "acct-1",
          symbol: "SAP",
          changePct: 2,
          marketValue: 50_000,
        }),
      ],
      { totalAum: 100_000, dayChange: 1_000 },
    );

    expect(drivers).toEqual({
      symbols: ["SAP"],
      items: [{ symbol: "SAP", href: "/fleet?highlight=SAP&accountId=acct-1" }],
      href: "/fleet?highlight=SAP&accountId=acct-1",
    });
  });

  it("keeps a third name when it clears the contribution floor", () => {
    const drivers = buildBridgeDayDrivers(
      [
        mover({
          id: "core",
          accountId: "acct-1",
          symbol: "NVDA",
          changePct: 1.5,
          marketValue: 80_000,
        }),
        mover({
          id: "btc",
          symbol: "BTC",
          changePct: -1,
          marketValue: 40_000,
          fleetView: "btc",
        }),
        mover({
          id: "eq-2",
          accountId: "acct-2",
          symbol: "CLSK",
          changePct: 2,
          marketValue: 25_000,
        }),
        mover({
          id: "eq-3",
          accountId: "acct-3",
          symbol: "SAP",
          changePct: 1.2,
          marketValue: 22_000,
        }),
        mover({
          id: "dust",
          symbol: "DUST",
          changePct: 8,
          marketValue: 1_000,
        }),
      ],
      { totalAum: 200_000, dayChange: 1_800 },
    );

    expect(drivers?.symbols).toEqual(["NVDA", "CLSK", "SAP"]);
    expect(drivers?.items).toHaveLength(3);
    expect(drivers?.items[1]).toEqual({
      symbol: "CLSK",
      href: "/fleet?highlight=CLSK&accountId=acct-2",
    });
    expect(drivers?.symbols).not.toContain("BTC");
  });

  it("hides micro names that fail the contribution floor", () => {
    expect(
      buildBridgeDayDrivers(
        [
          mover({
            id: "dust",
            symbol: "DUST",
            changePct: 50,
            marketValue: 5,
          }),
        ],
        { totalAum: 100_000, dayChange: 2.5 },
      ),
    ).toBeNull();
  });

  it("merges multi-account symbols so labels never repeat a ticker", () => {
    const drivers = buildBridgeDayDrivers(
      [
        mover({
          id: "a1",
          accountId: "acct-1",
          symbol: "AAPL",
          changePct: 1,
          marketValue: 30_000,
        }),
        mover({
          id: "a2",
          accountId: "acct-2",
          symbol: "aapl",
          changePct: 1,
          marketValue: 40_000, // larger |€| slice owns the Fleet href
        }),
        mover({
          id: "b1",
          symbol: "MSFT",
          changePct: 1,
          marketValue: 25_000, // clears driver floor after prior-mark formula
        }),
      ],
      { totalAum: 200_000, dayChange: 800 },
    );

    expect(drivers?.symbols).toEqual(["AAPL", "MSFT"]);
    expect(drivers?.items[0]).toEqual({
      symbol: "AAPL",
      href: "/fleet?highlight=AAPL&accountId=acct-2",
    });
    expect(
      drivers?.symbols.filter((s) => s.toUpperCase() === "AAPL"),
    ).toHaveLength(1);
  });

  it("pins the Fleet href to the largest slice, not the summed earlier lots", () => {
    const drivers = buildBridgeDayDrivers(
      [
        mover({
          id: "a1",
          accountId: "acct-1",
          symbol: "AAPL",
          changePct: 1,
          marketValue: 20_000,
        }),
        mover({
          id: "a2",
          accountId: "acct-2",
          symbol: "AAPL",
          changePct: 1,
          marketValue: 18_000, // running sum now exceeds the next slice
        }),
        mover({
          id: "a3",
          accountId: "acct-3",
          symbol: "AAPL",
          changePct: 1,
          marketValue: 30_000, // largest single lot
        }),
      ],
      { totalAum: 200_000, dayChange: 800 },
    );

    expect(drivers?.symbols).toEqual(["AAPL"]);
    expect(drivers?.items[0]?.href).toBe(
      "/fleet?highlight=AAPL&accountId=acct-3",
    );
  });

  it("prefers names aligned with the day over larger opposite moves", () => {
    const drivers = buildBridgeDayDrivers(
      [
        mover({
          id: "loser",
          symbol: "LOSE",
          changePct: -5,
          marketValue: 50_000, // -€2,500
        }),
        mover({
          id: "winner",
          symbol: "WIN",
          changePct: 2,
          marketValue: 40_000, // +€800
        }),
      ],
      { totalAum: 200_000, dayChange: 500 },
    );

    expect(drivers?.symbols).toEqual(["WIN"]);
    expect(drivers?.symbols).not.toContain("LOSE");
  });

  it("omits a large opposite-sign name even when it is the biggest |€| swing", () => {
    const drivers = buildBridgeDayDrivers(
      [
        mover({
          id: "bkng",
          symbol: "BKNG",
          changePct: -1.2,
          marketValue: 80_000, // ~−€970
        }),
        mover({
          id: "clsk",
          symbol: "CLSK",
          changePct: 3,
          marketValue: 20_000, // ~+€583
        }),
        mover({
          id: "btc",
          symbol: "BTC",
          changePct: 1,
          marketValue: 40_000, // ~+€396
          fleetView: "btc",
        }),
      ],
      { totalAum: 200_000, dayChange: 1_000 },
    );

    expect(drivers?.symbols).toEqual(["CLSK", "BTC"]);
    expect(drivers?.symbols).not.toContain("BKNG");
  });

  it("on a down day lists the largest losers, not the winners", () => {
    const drivers = buildBridgeDayDrivers(
      [
        mover({
          id: "bkng",
          symbol: "BKNG",
          changePct: -1.5,
          marketValue: 80_000,
        }),
        mover({
          id: "win",
          symbol: "CLSK",
          changePct: 4,
          marketValue: 10_000,
        }),
      ],
      { totalAum: 200_000, dayChange: -800 },
    );

    expect(drivers?.symbols).toEqual(["BKNG"]);
  });

  it("ranks quiet large holdings over tiny high-% names when given full book", () => {
    const book = buildBridgeTradableMovers([
      sourceRow({
        id: "core",
        symbol: "CORE",
        changePct: 0.8,
        marketValue: 100_000, // +€800
      }),
      ...Array.from({ length: 12 }, (_, i) =>
        sourceRow({
          id: `tiny-${i}`,
          symbol: `T${i}`,
          changePct: 9 + i * 0.1,
          marketValue: 200, // ~€18–20 each
        }),
      ),
    ]);
    // Top-|%| movers alone would miss CORE; full book must surface it.
    const drivers = buildBridgeDayDrivers(book, {
      totalAum: 150_000,
      dayChange: 1_000,
    });
    expect(drivers?.symbols[0]).toBe("CORE");
  });

  it("returns null for non-finite day change", () => {
    expect(
      buildBridgeDayDrivers(
        [mover({ id: "a", symbol: "NVDA", changePct: 2, marketValue: 50_000 })],
        { totalAum: 100_000, dayChange: Number.NaN },
      ),
    ).toBeNull();
  });
});

describe("buildBridgeAllocationHoldings", () => {
  it("ranks by value, merges multi-account tickers, rolls cash and BTC", () => {
    const rows = buildBridgeAllocationHoldings(
      [
        {
          id: "1",
          accountId: "a",
          symbol: "NVDA",
          name: "Nvidia",
          assetClass: "us_equity",
          marketValue: 40_000,
        },
        {
          id: "2",
          accountId: "b",
          symbol: "nvda",
          name: "Nvidia",
          assetClass: "us_equity",
          marketValue: 10_000,
        },
        {
          id: "3",
          accountId: "a",
          symbol: "BTC",
          name: "Bitcoin",
          assetClass: "bitcoin",
          marketValue: 30_000,
        },
        {
          id: "4",
          accountId: "a",
          symbol: "EUR",
          name: null,
          assetClass: "cash",
          marketValue: 20_000,
          currency: "EUR",
        },
      ],
      100_000,
    );

    expect(rows.map((r) => r.symbol)).toEqual(["NVDA", "BTC", "EUR"]);
    expect(rows[0]?.name).toBe("Nvidia");
    expect(rows.find((r) => r.kind === "btc")?.name).toBe("Bitcoin BTC");
    expect(rows[0]?.value).toBe(50_000);
    expect(rows[0]?.pct).toBeCloseTo(50, 5);
    expect(rows[0]?.href).toContain("highlight=NVDA");
    expect(rows.find((r) => r.kind === "btc")?.href).toBe("/fleet?view=btc");
    expect(rows.find((r) => r.kind === "cash")?.symbol).toBe("EUR");
    expect(rows.find((r) => r.kind === "cash")?.href).toBe("/fleet?view=cash");
  });

  it("attaches a 30d price delta from the primary account sparkline", () => {
    const closes = Array.from({ length: 31 }, (_, i) => (i === 0 ? 100 : 105));
    const dates = Array.from({ length: 31 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 8, 9 + i));
      return d.toISOString().slice(0, 10);
    });
    const rows = buildBridgeAllocationHoldings(
      [
        {
          id: "1",
          accountId: "a",
          symbol: "TSLA",
          name: "Tesla",
          assetClass: "us_equity",
          marketValue: 50_000,
          sparklineCloses: closes,
          sparklineDates: dates,
        },
        {
          id: "2",
          accountId: "b",
          symbol: "TSLA",
          name: "Tesla",
          assetClass: "us_equity",
          marketValue: 10_000,
          sparklineCloses: [1, 2, 3],
        },
        {
          id: "3",
          accountId: "a",
          symbol: "EUR",
          name: null,
          assetClass: "cash",
          marketValue: 40_000,
          currency: "EUR",
        },
      ],
      100_000,
    );
    expect(rows.find((r) => r.symbol === "TSLA")?.change30dPct).toBeCloseTo(
      5,
      5,
    );
    expect(
      rows.find((r) => r.kind === "cash")?.change30dPct ?? null,
    ).toBeNull();
  });

  it("hides the delta when the sparkline has no dates (no bar counting)", () => {
    const rows = buildBridgeAllocationHoldings(
      [
        {
          id: "1",
          accountId: "a",
          symbol: "MSTR",
          name: "Strategy",
          assetClass: "us_equity",
          marketValue: 10_000,
          sparklineCloses: Array.from({ length: 40 }, (_, i) => 100 + i),
        },
      ],
      10_000,
    );
    expect(rows[0]?.change30dPct ?? null).toBeNull();
  });

  it("prices a USD tape in EUR and leaves an EUR tape raw", () => {
    const start = Date.parse("2026-09-09T00:00:00.000Z");
    const dates = Array.from({ length: 31 }, (_, i) =>
      new Date(start + i * 86_400_000).toISOString().slice(0, 10),
    );
    const thenDate = dates[0] ?? "";
    const nowDate = dates[30] ?? "";
    const usdCloses = dates.map((_, i) => (i === 0 ? 100 : 110));
    const eurCloses = dates.map((_, i) => (i === 0 ? 50 : 55));
    const fx = new Map<string, number>([
      [historicalFxKey("USD", "EUR", thenDate), 0.9],
      [historicalFxKey("USD", "EUR", nowDate), 0.8],
    ]);
    const rows = buildBridgeAllocationHoldings(
      [
        {
          id: "usd",
          accountId: "a",
          symbol: "MSTR",
          name: "Strategy",
          assetClass: "us_equity",
          marketValue: 60_000,
          quoteCurrency: "USD",
          sparklineCloses: usdCloses,
          sparklineDates: dates,
        },
        {
          id: "eur",
          accountId: "a",
          symbol: "SAP",
          name: "Sap",
          assetClass: "eu_equity",
          marketValue: 40_000,
          quoteCurrency: "EUR",
          sparklineCloses: eurCloses,
          sparklineDates: dates,
        },
      ],
      100_000,
      { displayCurrency: "EUR", fxToDisplay: fx },
    );
    // 100×0.90 → 90, 110×0.80 → 88.
    expect(rows.find((r) => r.symbol === "MSTR")?.change30dPct).toBeCloseTo(
      ((88 - 90) / 90) * 100,
      5,
    );
    expect(rows.find((r) => r.symbol === "SAP")?.change30dPct).toBeCloseTo(
      10,
      5,
    );
  });

  it("prices a euro live close on a dollar tape once", () => {
    // Backfill bar is a cent dollar quote. The live bar is that quote already
    // in euros. Converting the live bar again was the −27,6 % GOOG figure.
    const start = Date.parse("2026-10-07T00:00:00.000Z");
    const dates = Array.from({ length: 31 }, (_, i) =>
      new Date(start + i * 86_400_000).toISOString().slice(0, 10),
    );
    const thenDate = dates[0] ?? "";
    const nowDate = dates[30] ?? "";
    const thenRate = 0.88864;
    const nowRate = 0.89061;
    const thenUsd = 347.37;
    const nowUsd = 281.74;
    const nowEur = Math.round(nowUsd * nowRate * 1e6) / 1e6;
    const closes = dates.map((_, i) => (i === 30 ? nowEur : thenUsd));
    const fx = new Map<string, number>([
      [historicalFxKey("USD", "EUR", thenDate), thenRate],
      [historicalFxKey("USD", "EUR", nowDate), nowRate],
    ]);
    const rows = buildBridgeAllocationHoldings(
      [
        {
          id: "goog",
          accountId: "a",
          symbol: "GOOG",
          name: "Alphabet",
          assetClass: "us_equity",
          marketValue: 11_291.42,
          quoteCurrency: "USD",
          sparklineCloses: closes,
          sparklineDates: dates,
        },
      ],
      11_291.42,
      { displayCurrency: "EUR", fxToDisplay: fx },
    );
    const thenEur = thenUsd * thenRate;
    const liveEur = nowUsd * nowRate;
    expect(rows[0]?.change30dPct).toBeCloseTo(
      ((liveEur - thenEur) / thenEur) * 100,
      2,
    );
  });

  it("unstamps a euro live close when the book is already in dollars", () => {
    const start = Date.parse("2026-10-07T00:00:00.000Z");
    const dates = Array.from({ length: 31 }, (_, i) =>
      new Date(start + i * 86_400_000).toISOString().slice(0, 10),
    );
    const thenDate = dates[0] ?? "";
    const nowDate = dates[30] ?? "";
    const thenUsd = 347.37;
    const nowUsd = 281.74;
    const nowRate = 0.89061;
    const nowEur = Math.round(nowUsd * nowRate * 1e6) / 1e6;
    const closes = dates.map((_, i) => (i === 30 ? nowEur : thenUsd));
    const fx = new Map<string, number>([
      [historicalFxKey("USD", "EUR", thenDate), 0.88864],
      [historicalFxKey("USD", "EUR", nowDate), nowRate],
    ]);
    const rows = buildBridgeAllocationHoldings(
      [
        {
          id: "goog",
          accountId: "a",
          symbol: "GOOG",
          name: "Alphabet",
          assetClass: "us_equity",
          marketValue: 11_291.42,
          quoteCurrency: "USD",
          sparklineCloses: closes,
          sparklineDates: dates,
        },
      ],
      11_291.42,
      { displayCurrency: "USD", fxToDisplay: fx },
    );
    expect(rows[0]?.change30dPct).toBeCloseTo(
      ((nowUsd - thenUsd) / thenUsd) * 100,
      2,
    );
  });

  it("hides the delta when historical FX or the tape currency is missing", () => {
    const start = Date.parse("2026-09-09T00:00:00.000Z");
    const dates = Array.from({ length: 31 }, (_, i) =>
      new Date(start + i * 86_400_000).toISOString().slice(0, 10),
    );
    const closes = dates.map((_, i) => (i === 0 ? 100 : 110));
    const thenDate = dates[0] ?? "";
    const partial = new Map<string, number>([
      [historicalFxKey("USD", "EUR", thenDate), 0.9],
    ]);
    const base = {
      accountId: "a",
      name: "Strategy",
      assetClass: "us_equity",
      sparklineCloses: closes,
      sparklineDates: dates,
    };
    const rows = buildBridgeAllocationHoldings(
      [
        {
          ...base,
          id: "missing-rate",
          symbol: "MSTR",
          marketValue: 40_000,
          quoteCurrency: "USD",
        },
        {
          ...base,
          id: "one-rate",
          symbol: "TSLA",
          marketValue: 30_000,
          quoteCurrency: "USD",
        },
        {
          ...base,
          id: "unknown",
          symbol: "QQQ",
          marketValue: 30_000,
        },
      ],
      100_000,
      { displayCurrency: "EUR", fxToDisplay: partial },
    );
    expect(
      rows.find((r) => r.symbol === "MSTR")?.change30dPct ?? null,
    ).toBeNull();
    expect(
      rows.find((r) => r.symbol === "TSLA")?.change30dPct ?? null,
    ).toBeNull();
    expect(
      rows.find((r) => r.symbol === "QQQ")?.change30dPct ?? null,
    ).toBeNull();
  });

  it("uses the larger account's tape currency when tickers merge", () => {
    const start = Date.parse("2026-09-09T00:00:00.000Z");
    const dates = Array.from({ length: 31 }, (_, i) =>
      new Date(start + i * 86_400_000).toISOString().slice(0, 10),
    );
    const eurCloses = dates.map((_, i) => (i === 0 ? 100 : 110));
    const usdCloses = dates.map((_, i) => (i === 0 ? 100 : 200));
    const rows = buildBridgeAllocationHoldings(
      [
        {
          id: "small",
          accountId: "us",
          symbol: "SAP",
          name: "Sap",
          assetClass: "us_equity",
          marketValue: 10_000,
          quoteCurrency: "USD",
          sparklineCloses: usdCloses,
          sparklineDates: dates,
        },
        {
          id: "large",
          accountId: "de",
          symbol: "SAP",
          name: "Sap",
          assetClass: "eu_equity",
          marketValue: 90_000,
          quoteCurrency: "EUR",
          sparklineCloses: eurCloses,
          sparklineDates: dates,
        },
      ],
      100_000,
      { displayCurrency: "EUR", fxToDisplay: new Map() },
    );
    expect(rows[0]?.change30dPct).toBeCloseTo(10, 5);
  });

  it("nets overdraft cash into the same fiat slice so weight stays ≤100%", () => {
    // Nina Beispiel: two positive giros + spouse overdraft on the same tenant.
    const aum = 6887.61 + 41.38 - 1402.37;
    const rows = buildBridgeAllocationHoldings(
      [
        {
          id: "giro-nina",
          accountId: "a",
          symbol: "EUR",
          name: "Cash",
          assetClass: "cash",
          marketValue: 6887.61,
          currency: "EUR",
        },
        {
          id: "giro-paul",
          accountId: "b",
          symbol: "EUR",
          name: "Cash",
          assetClass: "cash",
          marketValue: 41.38,
          currency: "EUR",
        },
        {
          id: "giro-max",
          accountId: "c",
          symbol: "EUR",
          name: "Cash",
          assetClass: "cash",
          marketValue: -1402.37,
          currency: "EUR",
        },
      ],
      aum,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe("cash");
    expect(rows[0]?.symbol).toBe("EUR");
    expect(rows[0]?.value).toBeCloseTo(aum, 5);
    expect(rows[0]?.pct).toBeCloseTo(100, 5);
  });

  it("omits a cash slice that nets to a liability", () => {
    const rows = buildBridgeAllocationHoldings(
      [
        {
          id: "eq",
          accountId: "a",
          symbol: "VWCE",
          name: "Vanguard FTSE All-World",
          assetClass: "etf",
          marketValue: 10_000,
        },
        {
          id: "od",
          accountId: "b",
          symbol: "EUR",
          name: "Cash",
          assetClass: "cash",
          marketValue: -2_000,
          currency: "EUR",
        },
      ],
      8_000,
    );

    expect(rows.map((r) => r.kind)).toEqual(["holding"]);
    expect(rows[0]?.symbol).toBe("VWCE");
    expect(rows[0]?.value).toBe(10_000);
    // Weight is vs net AUM — a liability in another bucket can still exceed 100%.
    expect(rows[0]?.pct).toBeCloseTo(125, 5);
  });

  it("splits multi-fiat cash into separate holdings slices", () => {
    const rows = buildBridgeAllocationHoldings(
      [
        {
          id: "1",
          accountId: "a",
          symbol: "EUR",
          name: null,
          assetClass: "cash",
          marketValue: 12_000,
          currency: "EUR",
        },
        {
          id: "2",
          accountId: "a",
          symbol: "USD",
          name: null,
          assetClass: "cash",
          marketValue: 8_000,
          currency: "USD",
        },
        {
          id: "3",
          accountId: "a",
          symbol: "AAPL",
          name: "Apple",
          assetClass: "us_equity",
          marketValue: 80_000,
        },
      ],
      100_000,
    );
    const cash = rows.filter((r) => r.kind === "cash");
    expect(cash.map((r) => r.symbol).sort()).toEqual(["EUR", "USD"]);
    expect(cash.find((r) => r.symbol === "EUR")?.value).toBe(12_000);
    expect(cash.find((r) => r.symbol === "USD")?.value).toBe(8_000);
  });

  it("caps named rows and folds the rest into Other", () => {
    const sources = Array.from({ length: 14 }, (_, i) => ({
      id: `id-${i}`,
      accountId: "a",
      symbol: `S${i}`,
      name: null,
      assetClass: "us_equity" as const,
      marketValue: 1000 - i * 10,
    }));
    const rows = buildBridgeAllocationHoldings(sources, 20_000, { limit: 5 });
    expect(rows).toHaveLength(6); // 5 named + Other
    const other = rows[rows.length - 1];
    expect(other?.kind).toBe("other");
    expect(other?.otherCount).toBe(9);
    expect(other?.href).toBe("/fleet");
  });

  it("defaults to nine named holdings before Other", () => {
    const sources = Array.from({ length: 12 }, (_, i) => ({
      id: `id-${i}`,
      accountId: "a",
      symbol: `S${i}`,
      name: null,
      assetClass: "us_equity" as const,
      marketValue: 1000 - i,
    }));
    const rows = buildBridgeAllocationHoldings(sources, 20_000);
    expect(rows.filter((r) => r.kind !== "other")).toHaveLength(9);
    expect(rows.find((r) => r.kind === "other")?.otherCount).toBe(3);
  });

  it("folds named holdings under 3% into Other even within the top-N cap", () => {
    const rows = buildBridgeAllocationHoldings(
      [
        {
          id: "1",
          accountId: "a",
          symbol: "BIG",
          name: "Big Co",
          assetClass: "us_equity",
          marketValue: 90_000,
        },
        {
          id: "2",
          accountId: "a",
          symbol: "TINY",
          name: "Tiny Co",
          assetClass: "us_equity",
          marketValue: 2_000,
        },
        {
          id: "3",
          accountId: "a",
          symbol: "SMALL",
          name: "Small Co",
          assetClass: "eu_equity",
          marketValue: 2_500,
        },
      ],
      100_000,
      { limit: 7, minPct: 3 },
    );
    expect(rows.map((r) => r.symbol)).toEqual(["BIG", "Other"]);
    expect(rows.find((r) => r.kind === "other")?.otherCount).toBe(2);
    expect(rows.find((r) => r.kind === "other")?.value).toBe(4_500);
  });
});

describe("parseBridgeAllocationViewMode", () => {
  it("accepts only known modes", () => {
    expect(parseBridgeAllocationViewMode("categories")).toBe("categories");
    expect(parseBridgeAllocationViewMode("holdings")).toBe("holdings");
    expect(parseBridgeAllocationViewMode("nope")).toBeNull();
  });
});
