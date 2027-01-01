import { describe, expect, it } from "vitest";

import {
  BENCHMARK_INDEX_BEHIND_DAYS,
  BENCHMARK_INDEX_IDS,
  BENCHMARK_INDEXES,
  type BenchmarkBar,
  type BenchmarkComparison,
  type BenchmarkFlow,
  type BenchmarkLogbookRow,
  type BenchmarkScope,
  type BenchmarkWealthPoint,
  type BenchmarkWindow,
  benchmarkCatchUpDays,
  benchmarkCloseOnOrBefore,
  benchmarkExpectedCloseDate,
  benchmarkFlowFromLogbook,
  benchmarkHistoryIsStale,
  benchmarkIndexBehindSince,
  benchmarkIndexDaysBehind,
  benchmarkWindowStart,
  buildBenchmarkFlows,
  compareWithIndex,
  findInternalMoves,
  normalizeBenchmarkBars,
  normalizeBenchmarkFlows,
  normalizeBenchmarkWealth,
} from "@/lib/captain/reports/benchmark-shared";

const bar = (date: string, close: number): BenchmarkBar => ({ date, close });
const night = (
  date: string,
  invested: number,
  total = invested,
): BenchmarkWealthPoint => ({ date, total, invested });
const flow = (date: string, amount: number): BenchmarkFlow => ({
  date,
  amount,
});

function compare(input: {
  wealth: BenchmarkWealthPoint[];
  bars: BenchmarkBar[];
  flows?: BenchmarkFlow[];
  unvaluedDates?: string[];
  scope?: BenchmarkScope;
  window?: BenchmarkWindow;
}): BenchmarkComparison {
  return compareWithIndex({
    wealth: input.wealth,
    bars: input.bars,
    flows: input.flows ?? [],
    unvaluedDates: input.unvaluedDates,
    scope: input.scope ?? "invested",
    window: input.window ?? "1y",
  });
}

function ok(comparison: BenchmarkComparison) {
  if (comparison.kind !== "ok") {
    throw new Error(`expected ok, got ${comparison.kind}`);
  }
  return comparison;
}

describe("BENCHMARK_INDEXES", () => {
  it("lists three EUR Xetra ETFs with unique ids", () => {
    expect(BENCHMARK_INDEX_IDS).toEqual(["msciWorld", "sp500", "dax"]);
    for (const index of BENCHMARK_INDEXES) {
      expect(index.symbol).toMatch(/\.DE$/);
      expect(index.symbol.startsWith(index.ticker)).toBe(true);
    }
  });
});

describe("normalizeBenchmarkBars", () => {
  it("sorts, drops bad closes and keeps the later row for a day", () => {
    expect(
      normalizeBenchmarkBars([
        bar("2025-01-03", 12),
        bar("2025-01-01", 10),
        bar("2025-01-02", 0),
        bar("2025-01-02", Number.NaN),
        bar("2025-01-03", 13),
        bar("bad", 9),
      ]),
    ).toEqual([bar("2025-01-01", 10), bar("2025-01-03", 13)]);
  });
});

describe("benchmarkCloseOnOrBefore", () => {
  const bars = [
    bar("2025-01-02", 10),
    bar("2025-01-03", 11),
    bar("2025-01-06", 12),
  ];

  it("uses the same day, or the last trading day before it", () => {
    expect(benchmarkCloseOnOrBefore(bars, "2025-01-03")).toBe(11);
    expect(benchmarkCloseOnOrBefore(bars, "2025-01-05")).toBe(11);
    expect(benchmarkCloseOnOrBefore(bars, "2025-02-01")).toBe(12);
  });

  it("is null before the first bar and on an empty tape", () => {
    expect(benchmarkCloseOnOrBefore(bars, "2025-01-01")).toBeNull();
    expect(benchmarkCloseOnOrBefore([], "2025-01-01")).toBeNull();
  });
});

describe("normalizeBenchmarkWealth", () => {
  it("sorts, trims timestamps, drops non-finite nights and keeps the later row", () => {
    expect(
      normalizeBenchmarkWealth([
        night("2025-01-02", 20, 30),
        night("2025-01-01T23:00:00Z", 10, 15),
        night("2025-01-02", 21, 31),
        { date: "2025-01-03", total: Number.NaN, invested: 1 },
        night("nope", 1),
      ]),
    ).toEqual([night("2025-01-01", 10, 15), night("2025-01-02", 21, 31)]);
  });

  it("keeps a flat or negative book", () => {
    expect(normalizeBenchmarkWealth([night("2025-01-01", 0, -50)])).toEqual([
      night("2025-01-01", 0, -50),
    ]);
  });
});

describe("normalizeBenchmarkFlows", () => {
  it("nets each day, drops days that net to zero and sorts", () => {
    expect(
      normalizeBenchmarkFlows([
        flow("2025-01-03", 100),
        flow("2025-01-01", 50),
        flow("2025-01-03", -40),
        flow("2025-01-02", 10),
        flow("2025-01-02", -10),
        flow("2025-01-04", Number.NaN),
        flow("bad", 5),
      ]),
    ).toEqual([flow("2025-01-01", 50), flow("2025-01-03", 60)]);
  });
});

describe("benchmarkWindowStart", () => {
  it("counts months back and clamps to the month's end", () => {
    expect(benchmarkWindowStart("3m", "2026-05-31")).toBe("2026-02-28");
    expect(benchmarkWindowStart("3m", "2026-12-07")).toBe("2026-09-07");
    expect(benchmarkWindowStart("1y", "2024-02-29")).toBe("2023-02-28");
    expect(benchmarkWindowStart("1y", "2026-12-07")).toBe("2025-12-07");
  });

  it("starts year to date on 31 December", () => {
    expect(benchmarkWindowStart("ytd", "2026-12-07")).toBe("2025-12-31");
    expect(benchmarkWindowStart("ytd", "2026-01-01")).toBe("2025-12-31");
  });
});

describe("compareWithIndex", () => {
  const bars = [
    bar("2025-01-01", 100),
    bar("2025-01-02", 110),
    bar("2025-01-03", 121),
  ];
  const wealth = [
    night("2025-01-01", 1000, 1500),
    night("2025-01-02", 1050, 1600),
    night("2025-01-03", 1100, 1700),
  ];

  it("puts the first night's Finanzwerte into the ETF at that close", () => {
    const result = ok(compare({ wealth, bars }));
    expect(result.points).toEqual([
      { date: "2025-01-01", yours: 1000, index: 1000 },
      { date: "2025-01-02", yours: 1050, index: 1100 },
      { date: "2025-01-03", yours: 1100, index: 1210 },
    ]);
    expect(result.summary).toMatchObject({
      from: "2025-01-01",
      to: "2025-01-03",
      indexTo: "2025-01-03",
      startValue: 1000,
      yoursEnd: 1100,
      moneyIn: 0,
      moneyOut: 0,
      yoursGain: 100,
      shortfall: 0,
      unvalued: 0,
    });
    expect(result.summary.indexEnd).toBeCloseTo(1210, 6);
    expect(result.summary.indexGain).toBeCloseTo(210, 6);
    expect(result.summary.difference).toBeCloseTo(-110, 6);
    expect(benchmarkIndexDaysBehind(result.summary)).toBe(0);
  });

  it("reports the old close date when the index tape stops early", () => {
    // Quotes end on 03.01; the wealth tape runs on to 13.01.
    const result = ok(
      compare({
        wealth: [...wealth, night("2025-01-13", 1200, 1800)],
        bars,
      }),
    );
    expect(result.summary.to).toBe("2025-01-13");
    expect(result.summary.indexTo).toBe("2025-01-03");
    // Weekdays 06.01–10.01 and 13.01.
    expect(benchmarkIndexDaysBehind(result.summary)).toBe(6);
    expect(benchmarkIndexDaysBehind(result.summary)).toBeGreaterThanOrEqual(
      BENCHMARK_INDEX_BEHIND_DAYS,
    );
  });

  it("does not flag Xetra's holiday closures as a lagging index", () => {
    // Easter: last close Thursday 17.04, Good Friday and Easter Monday shut.
    expect(
      benchmarkIndexDaysBehind({ indexTo: "2025-04-17", to: "2025-04-21" }),
    ).toBe(2);
    // Christmas: last close 23.12, shut 24.–26.12, still only 27.12 later.
    expect(
      benchmarkIndexDaysBehind({ indexTo: "2025-12-23", to: "2025-12-29" }),
    ).toBe(4);
    expect(
      benchmarkIndexDaysBehind({ indexTo: "2025-12-23", to: "2025-12-29" }),
    ).toBeLessThan(BENCHMARK_INDEX_BEHIND_DAYS);
  });

  it("swaps only Finanzwerte on the wealth line; cash stays as it is", () => {
    const result = ok(compare({ wealth, bars, scope: "wealth" }));
    expect(result.points.map((point) => point.yours)).toEqual([
      1500, 1600, 1700,
    ]);
    expect(result.points.map((point) => point.index)).toEqual([
      1500, 1650, 1810,
    ]);
    // The cards compare Finanzwerte whatever line is drawn.
    expect(result.summary.difference).toBeCloseTo(-110, 6);
  });

  it("buys the ETF with the same money on the same day", () => {
    const result = ok(
      compare({
        wealth: [
          night("2025-01-01", 1000),
          night("2025-01-02", 1500),
          night("2025-01-03", 2800),
        ],
        bars: [
          bar("2025-01-01", 100),
          bar("2025-01-02", 100),
          bar("2025-01-03", 200),
        ],
        flows: [flow("2025-01-02", 500)],
      }),
    );
    expect(result.points.map((point) => point.index)).toEqual([
      1000, 1500, 3000,
    ]);
    expect(result.summary).toMatchObject({
      moneyIn: 500,
      moneyOut: 0,
      yoursGain: 1300,
      indexGain: 1500,
      difference: -200,
    });
  });

  it("takes money out at that day's close and never goes short", () => {
    const result = ok(
      compare({
        wealth: [night("2025-01-01", 1000), night("2025-01-02", 300)],
        bars: [bar("2025-01-01", 100), bar("2025-01-02", 50)],
        flows: [flow("2025-01-02", -800)],
      }),
    );
    expect(result.points[1]).toEqual({
      date: "2025-01-02",
      yours: 300,
      index: 0,
    });
    expect(result.summary).toMatchObject({
      moneyOut: 800,
      shortfall: 300,
      indexEnd: 0,
      // Only 500 € could come out of the ETF: 0 − 1000 + 500.
      indexGain: -500,
      // 300 − 1000 + 800.
      yoursGain: 100,
      difference: 300,
    });
  });

  it("pays out a part sale without a shortfall", () => {
    const result = ok(
      compare({
        wealth: [night("2025-01-01", 1000), night("2025-01-02", 600)],
        bars: [bar("2025-01-01", 100), bar("2025-01-02", 100)],
        flows: [flow("2025-01-02", -400)],
      }),
    );
    expect(result.summary).toMatchObject({
      indexEnd: 600,
      shortfall: 0,
      indexGain: 0,
    });
  });

  it("mirrors a weekend booking at the last close before it", () => {
    const result = ok(
      compare({
        wealth: [
          night("2025-01-03", 1000),
          night("2025-01-04", 1100),
          night("2025-01-06", 1100),
        ],
        bars: [bar("2025-01-03", 100), bar("2025-01-06", 200)],
        flows: [flow("2025-01-04", 100)],
      }),
    );
    // Saturday's 100 € buys at Friday's 100: 11 units, worth 2200 on Monday.
    expect(result.points.map((point) => point.index)).toEqual([
      1000, 1100, 2200,
    ]);
  });

  it("leaves out flows on the first night and after the last night", () => {
    const result = ok(
      compare({
        wealth: [night("2025-01-01", 1000), night("2025-01-02", 1000)],
        bars: [bar("2025-01-01", 100), bar("2025-01-02", 100)],
        flows: [flow("2025-01-01", 999), flow("2025-01-05", 999)],
      }),
    );
    expect(result.summary.moneyIn).toBe(0);
    expect(result.summary.indexEnd).toBe(1000);
  });

  it("starts on the first night the index has a close for", () => {
    const result = ok(
      compare({
        wealth: [
          night("2025-01-01", 500),
          night("2025-01-02", 800),
          night("2025-01-03", 900),
          night("2025-01-04", 950),
        ],
        bars: [bar("2025-01-03", 10), bar("2025-01-04", 11)],
        flows: [flow("2025-01-02", 300)],
      }),
    );
    expect(result.summary.from).toBe("2025-01-03");
    expect(result.summary.startValue).toBe(900);
    expect(result.summary.moneyIn).toBe(0);
    expect(result.points).toHaveLength(2);
  });

  it("cuts the window to the chosen period", () => {
    const longWealth = [
      night("2025-06-01", 100),
      night("2025-09-30", 200),
      night("2025-12-31", 300),
      night("2026-03-01", 400),
      night("2026-03-31", 500),
    ];
    const longBars = [bar("2025-01-01", 10)];
    expect(
      ok(compare({ wealth: longWealth, bars: longBars, window: "3m" })).summary
        .from,
    ).toBe("2025-12-31");
    expect(
      ok(compare({ wealth: longWealth, bars: longBars, window: "ytd" })).summary
        .from,
    ).toBe("2025-12-31");
    expect(
      ok(compare({ wealth: longWealth, bars: longBars, window: "1y" })).summary
        .from,
    ).toBe("2025-06-01");
  });

  it("starts an empty book at zero units and buys in later", () => {
    const result = ok(
      compare({
        wealth: [night("2025-01-01", 0), night("2025-01-02", 100)],
        bars: [bar("2025-01-01", 10), bar("2025-01-02", 20)],
        flows: [flow("2025-01-02", 100)],
      }),
    );
    expect(result.points.map((point) => point.index)).toEqual([0, 100]);
  });

  it("counts only the value-less transfers inside the window", () => {
    const result = ok(
      compare({
        wealth,
        bars,
        unvaluedDates: ["2024-12-31", "2025-01-01", "2025-01-02", "2025-02-01"],
      }),
    );
    expect(result.summary.unvalued).toBe(1);
  });

  it("asks for more history with fewer than two nights", () => {
    expect(compare({ wealth: [], bars }).kind).toBe("noWealth");
    expect(compare({ wealth: [night("2025-01-01", 1)], bars }).kind).toBe(
      "noWealth",
    );
  });

  it("waits for the index when it covers fewer than two nights", () => {
    expect(compare({ wealth, bars: [] }).kind).toBe("noIndex");
    expect(compare({ wealth, bars: [bar("2025-01-03", 100)] }).kind).toBe(
      "noIndex",
    );
  });
});

describe("benchmarkHistoryIsStale", () => {
  // 2025-03-10 is a Monday.
  const base = { minBars: 20, today: "2025-03-10" };

  it("is stale when short or empty", () => {
    expect(
      benchmarkHistoryIsStale({
        ...base,
        barCount: 19,
        lastBarDate: "2025-03-10",
      }),
    ).toBe(true);
    expect(
      benchmarkHistoryIsStale({ ...base, barCount: 500, lastBarDate: null }),
    ).toBe(true);
  });

  it("stays fresh with the last weekday's close, over the weekend too", () => {
    for (const today of ["2025-03-08", "2025-03-09", "2025-03-10"]) {
      expect(
        benchmarkHistoryIsStale({
          ...base,
          today,
          barCount: 500,
          lastBarDate: "2025-03-07",
        }),
      ).toBe(false);
    }
  });

  it("is stale as soon as one weekday's close is missing", () => {
    // Friday's bar on Tuesday: Monday's close is due (was fresh up to 4 days).
    expect(
      benchmarkHistoryIsStale({
        ...base,
        today: "2025-03-11",
        barCount: 500,
        lastBarDate: "2025-03-07",
      }),
    ).toBe(true);
    // Thursday's bar on Monday: Friday's close is due.
    expect(
      benchmarkHistoryIsStale({
        ...base,
        barCount: 500,
        lastBarDate: "2025-03-06",
      }),
    ).toBe(true);
  });

  it("is stale on a bad date", () => {
    expect(
      benchmarkHistoryIsStale({ ...base, barCount: 500, lastBarDate: "x" }),
    ).toBe(true);
    expect(
      benchmarkHistoryIsStale({
        ...base,
        today: "x",
        barCount: 500,
        lastBarDate: "2025-03-07",
      }),
    ).toBe(true);
  });

  it("refreshes well before the page calls the quotes behind", () => {
    // Fresh tape on Tuesday night: Monday's close is due, so the newest bar
    // a fresh tape can lag the last night by is under the note threshold.
    const today = "2025-03-11";
    const expected = benchmarkExpectedCloseDate(today);
    expect(expected).toBe("2025-03-10");
    expect(
      benchmarkIndexDaysBehind({ to: today, indexTo: expected ?? "" }),
    ).toBeLessThan(BENCHMARK_INDEX_BEHIND_DAYS);
    // Over a weekend: Friday's close against a Monday night.
    expect(
      benchmarkIndexDaysBehind({ to: "2025-03-10", indexTo: "2025-03-07" }),
    ).toBeLessThan(BENCHMARK_INDEX_BEHIND_DAYS);
  });
});

describe("benchmarkIndexBehindSince", () => {
  it("speaks up when both tapes stopped on the same old day", () => {
    // Seen on prod: closes and wealth nights both end on 05.11.2026.
    const summary = { to: "2026-11-05", indexTo: "2026-11-05" };
    expect(benchmarkIndexDaysBehind(summary)).toBe(0);
    expect(
      benchmarkIndexBehindSince({
        summary,
        lastBarDate: "2026-11-05",
        today: "2026-12-26",
      }),
    ).toBe("2026-11-05");
  });

  it("speaks up when the closes stop before the wealth nights do", () => {
    expect(
      benchmarkIndexBehindSince({
        summary: { to: "2026-12-15", indexTo: "2026-12-04" },
        lastBarDate: "2026-12-04",
        today: "2026-12-16",
      }),
    ).toBe("2026-12-04");
  });

  it("stays quiet on fresh closes, even when the wealth nights stopped", () => {
    expect(
      benchmarkIndexBehindSince({
        summary: { to: "2026-12-15", indexTo: "2026-12-15" },
        lastBarDate: "2026-12-15",
        today: "2026-12-16",
      }),
    ).toBeNull();
    // The closes run to yesterday; only the wealth tape is old.
    expect(
      benchmarkIndexBehindSince({
        summary: { to: "2026-11-05", indexTo: "2026-11-05" },
        lastBarDate: "2026-12-15",
        today: "2026-12-16",
      }),
    ).toBeNull();
  });

  it("does not mistake weekends or exchange holidays for old closes", () => {
    const quiet = (lastBarDate: string, today: string) =>
      expect(
        benchmarkIndexBehindSince({
          summary: { to: lastBarDate, indexTo: lastBarDate },
          lastBarDate,
          today,
        }),
      ).toBeNull();
    // Friday's close read on Sunday and on Monday.
    quiet("2026-12-11", "2026-12-13");
    quiet("2026-12-11", "2026-12-14");
    // Easter 2026: last close Thursday 02.04, back on Tuesday 07.04.
    quiet("2026-04-02", "2026-04-07");
    // Christmas 2025: last close 23.12, Monday's close not fetched yet.
    quiet("2025-12-23", "2025-12-30");
  });

  it("stays quiet without a stored close or on a bad date", () => {
    const summary = { to: "2026-11-05", indexTo: "2026-11-05" };
    expect(
      benchmarkIndexBehindSince({
        summary,
        lastBarDate: null,
        today: "2026-12-26",
      }),
    ).toBeNull();
    expect(
      benchmarkIndexBehindSince({
        summary,
        lastBarDate: "2026-11-05",
        today: "x",
      }),
    ).toBeNull();
  });
});

describe("benchmarkExpectedCloseDate", () => {
  it("is the last weekday before today", () => {
    expect(benchmarkExpectedCloseDate("2025-03-11")).toBe("2025-03-10");
    expect(benchmarkExpectedCloseDate("2025-03-10")).toBe("2025-03-07");
    expect(benchmarkExpectedCloseDate("2025-03-09")).toBe("2025-03-07");
    expect(benchmarkExpectedCloseDate("2025-03-08")).toBe("2025-03-07");
    expect(benchmarkExpectedCloseDate("2025-01-01")).toBe("2024-12-31");
    expect(benchmarkExpectedCloseDate("x")).toBeNull();
  });
});

describe("benchmarkCatchUpDays", () => {
  const base = { today: "2025-03-10", minDays: 30, maxDays: 504 };

  it("asks for at least the minimum when only a few bars are missing", () => {
    expect(benchmarkCatchUpDays({ ...base, lastBarDate: "2025-03-05" })).toBe(
      30,
    );
  });

  it("reaches back past the newest bar after a long gap", () => {
    // 7 weeks without a visit: 49 days back plus the bar itself.
    expect(benchmarkCatchUpDays({ ...base, lastBarDate: "2025-01-20" })).toBe(
      50,
    );
  });

  it("caps at the full tape, and asks for it without a usable date", () => {
    expect(benchmarkCatchUpDays({ ...base, lastBarDate: "2022-01-01" })).toBe(
      504,
    );
    expect(benchmarkCatchUpDays({ ...base, lastBarDate: null })).toBe(504);
    expect(benchmarkCatchUpDays({ ...base, lastBarDate: "x" })).toBe(504);
  });
});

function row(overrides: Partial<BenchmarkLogbookRow>): BenchmarkLogbookRow {
  return {
    accountType: "depot",
    symbol: "AAPL",
    transactionType: "buy",
    transactionDate: "2025-03-03",
    quantity: null,
    amountEur: -1000,
    currency: "EUR",
    fxRate: 1,
    fee: null,
    feeBase: null,
    tax: null,
    taxBase: null,
    ...overrides,
  };
}

describe("benchmarkFlowFromLogbook", () => {
  it("counts a buy as money in, fee included (base before native)", () => {
    expect(benchmarkFlowFromLogbook(row({ fee: 9, feeBase: 5 }))).toEqual(
      flow("2025-03-03", 1005),
    );
    expect(benchmarkFlowFromLogbook(row({ fee: 9 }))).toEqual(
      flow("2025-03-03", 1009),
    );
  });

  it("converts a foreign fee with the booking's rate, not as euros", () => {
    // USD buy: 1 000 € gross, fee 10 USD at 0.9 → 9 €.
    expect(
      benchmarkFlowFromLogbook(row({ currency: "USD", fxRate: 0.9, fee: 10 })),
    ).toEqual(flow("2025-03-03", 1009));
    // No usable rate: the fee is left out rather than counted as 10 €.
    expect(
      benchmarkFlowFromLogbook(row({ currency: "USD", fxRate: null, fee: 10 })),
    ).toEqual(flow("2025-03-03", 1000));
  });

  it("counts a sale as money out after fee and tax, never below zero", () => {
    expect(
      benchmarkFlowFromLogbook(
        row({ transactionType: "sell", amountEur: 1000, fee: 5, taxBase: 50 }),
      ),
    ).toEqual(flow("2025-03-03", -945));
    expect(
      benchmarkFlowFromLogbook(
        row({ transactionType: "sell", amountEur: 10, fee: 50 }),
      ),
    ).toEqual(flow("2025-03-03", 0));
  });

  it("counts a dividend paid out as money out after tax", () => {
    expect(
      benchmarkFlowFromLogbook(
        row({ transactionType: "dividend", amountEur: 100, tax: 26.38 }),
      ),
    ).toEqual(flow("2025-03-03", -73.62));
  });

  it("mirrors transfers and opening balances by their value", () => {
    expect(
      benchmarkFlowFromLogbook(
        row({ transactionType: "transfer_in", amountEur: 300 }),
      ),
    ).toEqual(flow("2025-03-03", 300));
    expect(
      benchmarkFlowFromLogbook(
        row({ transactionType: "opening_balance", amountEur: -700 }),
      ),
    ).toEqual(flow("2025-03-03", 700));
    expect(
      benchmarkFlowFromLogbook(
        row({ transactionType: "transfer_out", amountEur: 200 }),
      ),
    ).toEqual(flow("2025-03-03", -200));
  });

  it("flags a transfer without a value instead of guessing one", () => {
    for (const transactionType of [
      "transfer_in",
      "transfer_out",
      "opening_balance",
    ]) {
      expect(
        benchmarkFlowFromLogbook(row({ transactionType, amountEur: 0 })),
      ).toBe("unvalued");
    }
  });

  it("skips cash, credit cards, other bookings and bad dates", () => {
    expect(benchmarkFlowFromLogbook(row({ symbol: " eur " }))).toBeNull();
    expect(
      benchmarkFlowFromLogbook(row({ accountType: "credit_card" })),
    ).toBeNull();
    expect(
      benchmarkFlowFromLogbook(row({ transactionType: "stock_split" })),
    ).toBeNull();
    expect(
      benchmarkFlowFromLogbook(row({ transactionDate: "someday" })),
    ).toBeNull();
  });
});

describe("buildBenchmarkFlows", () => {
  it("nets flows per day and lists value-less transfers by date", () => {
    expect(
      buildBenchmarkFlows([
        row({ transactionDate: "2025-03-04", amountEur: -500 }),
        row({ transactionDate: "2025-03-03", amountEur: -1000 }),
        row({
          transactionDate: "2025-03-04",
          transactionType: "sell",
          amountEur: 200,
        }),
        row({
          transactionDate: "2025-03-05",
          transactionType: "transfer_in",
          amountEur: 0,
        }),
        row({
          transactionDate: "2025-03-01",
          transactionType: "transfer_out",
          amountEur: 0,
        }),
        row({ symbol: "CASH", transactionDate: "2025-03-06" }),
      ]),
    ).toEqual({
      flows: [flow("2025-03-03", 1000), flow("2025-03-04", 300)],
      unvaluedDates: ["2025-03-01", "2025-03-05"],
    });
  });
});

const move = (
  transactionType: "transfer_in" | "transfer_out",
  transactionDate: string,
  quantity: number | null,
  symbol = "BTC",
  amountEur = transactionType === "transfer_in" ? 5000 : -5000,
) => row({ transactionType, transactionDate, quantity, symbol, amountEur });

describe("findInternalMoves", () => {
  it("pairs a transfer out with the transfer in of the same count", () => {
    expect(
      findInternalMoves([
        move("transfer_out", "2025-09-24", 10, "AAPL"),
        move("transfer_in", "2025-10-03", 10, "aapl "),
      ]),
    ).toEqual(new Set([0, 1]));
  });

  it("pairs either order and allows a small network fee", () => {
    expect(
      findInternalMoves([
        move("transfer_in", "2025-03-01", 0.995),
        move("transfer_out", "2025-03-02", 1),
      ]),
    ).toEqual(new Set([0, 1]));
  });

  it("pairs an in leg rounded up by one satoshi", () => {
    expect(
      findInternalMoves([
        move("transfer_out", "2025-03-01", 0.5),
        move("transfer_in", "2025-03-04", 0.50000001),
      ]),
    ).toEqual(new Set([0, 1]));
  });

  it("does not pair other symbols, far dates, big gaps or a bigger in leg", () => {
    const out = move("transfer_out", "2025-03-01", 1);
    expect(
      findInternalMoves([
        out,
        move("transfer_in", "2025-03-02", 1, "ETH"),
        move("transfer_in", "2025-04-02", 1),
        move("transfer_in", "2025-03-02", 0.97),
        move("transfer_in", "2025-03-02", 1.01),
        move("transfer_in", "2025-03-02", null),
      ]).size,
    ).toBe(0);
  });

  it("pairs each in leg once, with the nearest out leg", () => {
    expect(
      findInternalMoves([
        move("transfer_out", "2025-03-01", 1),
        move("transfer_out", "2025-03-10", 1),
        move("transfer_in", "2025-03-09", 1),
      ]),
    ).toEqual(new Set([1, 2]));
  });

  it("never pairs an opening balance or a buy", () => {
    expect(
      findInternalMoves([
        move("transfer_out", "2025-03-01", 1),
        row({ transactionType: "opening_balance", quantity: 1 }),
        row({ transactionType: "buy", quantity: 1 }),
      ]).size,
    ).toBe(0);
  });
});

describe("buildBenchmarkFlows with moves between own accounts", () => {
  it("leaves both legs out, valued or not", () => {
    expect(
      buildBenchmarkFlows([
        move("transfer_out", "2025-09-24", 10, "AAPL", -40_000),
        move("transfer_in", "2025-10-03", 10, "AAPL", 0),
        move("transfer_in", "2025-10-05", 2, "MSFT", 700),
      ]),
    ).toEqual({ flows: [flow("2025-10-05", 700)], unvaluedDates: [] });
  });
});
