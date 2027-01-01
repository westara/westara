import { describe, expect, it } from "vitest";

import {
  allocationDeltaFxNeeds,
  BRIDGE_ALLOCATION_BTC_SHARE_FACT_MONTHS,
  BRIDGE_ALLOCATION_PRICE_LOOKBACK_SESSIONS,
  buildBridgeAllocationFact,
  buildBtcShareHighFact,
  priceChangePctFromCloses,
  priceChangePctOverDays,
  usdTapeClose,
} from "@/lib/captain/bridge/bridge-allocation-insight-shared";
import { computeTreasuryBreakdown } from "@/lib/captain/bridge/treasury-shared";

describe("priceChangePctFromCloses", () => {
  it("returns null when the series is too short", () => {
    expect(priceChangePctFromCloses([100, 110])).toBeNull();
    expect(
      priceChangePctFromCloses(
        Array.from(
          { length: BRIDGE_ALLOCATION_PRICE_LOOKBACK_SESSIONS },
          () => 10,
        ),
      ),
    ).toBeNull();
  });

  it("computes the lookback percent from the latest close", () => {
    const closes = Array.from(
      { length: BRIDGE_ALLOCATION_PRICE_LOOKBACK_SESSIONS + 1 },
      (_, i) => (i === 0 ? 100 : 102),
    );
    // then=100 (index 0), now=102 → +2%
    expect(priceChangePctFromCloses(closes)).toBeCloseTo(2, 5);
  });

  it("returns null for non-positive closes", () => {
    const closes = Array.from(
      { length: BRIDGE_ALLOCATION_PRICE_LOOKBACK_SESSIONS + 1 },
      () => 0,
    );
    expect(priceChangePctFromCloses(closes)).toBeNull();
  });
});

describe("buildBtcShareHighFact", () => {
  function seriesOf(
    count: number,
    weight: number,
    asOf = "2026-10-09",
  ): { date: string; btcWeight: number }[] {
    const out: { date: string; btcWeight: number }[] = [];
    const end = new Date(`${asOf}T12:00:00.000Z`);
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(end);
      d.setUTCDate(d.getUTCDate() - i);
      out.push({
        date: d.toISOString().slice(0, 10),
        btcWeight: weight,
      });
    }
    return out;
  }

  it("hides when history is thin", () => {
    expect(
      buildBtcShareHighFact(36, seriesOf(10, 30), { asOf: "2026-10-09" }),
    ).toBeNull();
  });

  it("hides when current weight is below the window max", () => {
    const series = seriesOf(60, 40, "2026-10-09");
    series[series.length - 1] = { date: "2026-10-09", btcWeight: 30 };
    expect(
      buildBtcShareHighFact(30, series, { asOf: "2026-10-09" }),
    ).toBeNull();
  });

  it("emits when current weight matches the window high", () => {
    const series = seriesOf(60, 30, "2026-10-09");
    series[series.length - 1] = { date: "2026-10-09", btcWeight: 36 };
    expect(buildBtcShareHighFact(36, series, { asOf: "2026-10-09" })).toEqual({
      kind: "btc_share_high",
      weightPct: 36,
      months: BRIDGE_ALLOCATION_BTC_SHARE_FACT_MONTHS,
    });
  });

  it("returns null for missing or zero weight", () => {
    expect(buildBtcShareHighFact(null, seriesOf(60, 20))).toBeNull();
    expect(buildBtcShareHighFact(0, seriesOf(60, 20))).toBeNull();
  });
});

describe("buildBridgeAllocationFact", () => {
  const asOf = "2026-10-09";
  /** 60 days at 5 %, latest day at the share under test (a window high). */
  function highSeries(latest: number) {
    const end = new Date(`${asOf}T12:00:00.000Z`);
    return Array.from({ length: 60 }, (_, i) => {
      const d = new Date(end);
      d.setUTCDate(d.getUTCDate() - (59 - i));
      return {
        date: d.toISOString().slice(0, 10),
        btcWeight: i === 59 ? latest : 5,
      };
    });
  }

  it("hides the fact for a mixed BTC + XBT book (history is BTC only)", () => {
    // Showcase sample: BTC 1.132,90 + XBT 400,00 on a 10.000 book.
    const t = computeTreasuryBreakdown([
      { symbol: "BTC", assetClass: "bitcoin", marketValue: 1132.9 },
      { symbol: "BTCB2", assetClass: "bitcoin", marketValue: 400 },
      { symbol: "AAPL", assetClass: "us_equity", marketValue: 8467.1 },
    ]);
    expect(t.btcValue).toBe(1132.9);
    expect(t.xbtValue).toBe(400);
    // Combined share: (1132,90 + 400) / 10.000 = 15,329 % -> 11,3 + 4,0.
    expect(t.btcPct + t.xbtPct).toBeCloseTo(15.3, 5);
    expect(
      buildBridgeAllocationFact(t, highSeries(t.btcPct), { asOf }),
    ).toBeNull();
    expect(
      buildBridgeAllocationFact(t, highSeries(t.btcPct + t.xbtPct), { asOf }),
    ).toBeNull();
  });

  it("keeps the BTC share and history check for a BTC-only book", () => {
    const t = computeTreasuryBreakdown([
      { symbol: "BTC", assetClass: "bitcoin", marketValue: 1132.9 },
      { symbol: "AAPL", assetClass: "us_equity", marketValue: 8867.1 },
    ]);
    expect(
      buildBridgeAllocationFact(t, highSeries(t.btcPct), { asOf }),
    ).toEqual({
      kind: "btc_share_high",
      weightPct: t.btcPct,
      months: BRIDGE_ALLOCATION_BTC_SHARE_FACT_MONTHS,
    });
    // History peaked above today's share: the existing check still hides it.
    const past = highSeries(t.btcPct).map((p, i) =>
      i === 30 ? { ...p, btcWeight: 40 } : p,
    );
    expect(buildBridgeAllocationFact(t, past, { asOf })).toBeNull();
  });

  it("stays hidden for an XBT-only book (btcPct is 0)", () => {
    const t = computeTreasuryBreakdown([
      { symbol: "BTCB2", assetClass: "bitcoin", marketValue: 400 },
      { symbol: "AAPL", assetClass: "us_equity", marketValue: 9600 },
    ]);
    expect(buildBridgeAllocationFact(t, highSeries(4), { asOf })).toBeNull();
  });
});

describe("usdTapeClose", () => {
  it("keeps a cent dollar print and restores one from an euro stamp", () => {
    expect(usdTapeClose(347.37, 0.88864)).toBe(347.37);
    expect(usdTapeClose(282.32, 0.8964)).toBe(282.32);
    expect(usdTapeClose(250.920461, 0.89061)).toBe(281.74);
    expect(usdTapeClose(146.225712, 0.88864)).toBe(164.55);
  });

  it("leaves a close alone when it is not a cent quote times the rate", () => {
    expect(usdTapeClose(123.456789, 0.89)).toBe(123.456789);
    expect(usdTapeClose(100, 0)).toBe(100);
  });
});

describe("priceChangePctOverDays (30 T = calendar days)", () => {
  /** Calendar-daily ISO dates (BTC-like tape). */
  function calendarDays(start: string, n: number): string[] {
    const d = new Date(`${start}T00:00:00.000Z`);
    return Array.from({ length: n }, (_, i) => {
      const day = new Date(d);
      day.setUTCDate(d.getUTCDate() + i);
      return day.toISOString().slice(0, 10);
    });
  }

  /** Daily ISO dates starting at `start`, `n` days, skipping weekends. */
  function tradingDays(start: string, n: number): string[] {
    const out: string[] = [];
    const d = new Date(`${start}T00:00:00.000Z`);
    while (out.length < n) {
      const wd = d.getUTCDay();
      if (wd !== 0 && wd !== 6) out.push(d.toISOString().slice(0, 10));
      d.setUTCDate(d.getUTCDate() + 1);
    }
    return out;
  }

  // Public NASDAQ MSTR closes (USD), Aug 17 – Oct 9 2026, trading days only.
  const MSTR: Array<[string, number]> = [
    ["2026-08-17", 97.68],
    ["2026-08-18", 92.52],
    ["2026-08-19", 104.25],
    ["2026-08-20", 112.39],
    ["2026-08-21", 119.25],
    ["2026-08-24", 122.63],
    ["2026-08-25", 126.83],
    ["2026-08-26", 123.19],
    ["2026-08-27", 137.4],
    ["2026-08-28", 127.31],
    ["2026-08-31", 132.94],
    ["2026-09-01", 124.88],
    ["2026-09-02", 123.19],
    ["2026-09-03", 144.82],
    ["2026-09-04", 142.8],
    ["2026-09-08", 136.52],
    ["2026-09-09", 132.7],
    ["2026-09-10", 128.56],
    ["2026-09-11", 130.97],
    ["2026-09-14", 136.94],
    ["2026-09-15", 129.6],
    ["2026-09-16", 126.18],
    ["2026-09-17", 132.25],
    ["2026-09-18", 153.92],
    ["2026-09-21", 168.5],
    ["2026-09-22", 167.33],
    ["2026-09-23", 162.2],
    ["2026-09-24", 161.61],
    ["2026-09-25", 158.61],
    ["2026-09-28", 157.14],
    ["2026-09-29", 154.67],
    ["2026-09-30", 153.09],
    ["2026-10-01", 160.5],
    ["2026-10-02", 160.01],
    ["2026-10-05", 164.43],
    ["2026-10-06", 164.55],
    ["2026-10-07", 153.37],
    ["2026-10-08", 151.47],
    ["2026-10-09", 154.34],
  ];

  it("MSTR regression: 30 days ≈ +16,3 %, not the bar-count +37 %", () => {
    // A tape with a few missing bars (here Sep 21–25) is enough for
    // "30 bars back" to land on Aug 20, deep in the late-August rally.
    const gappy = MSTR.filter(([d]) => d < "2026-09-21" || d > "2026-09-25");
    const dates = gappy.map(([d]) => d);
    const closes = gappy.map(([, c]) => c);
    expect(priceChangePctFromCloses(closes)).toBeCloseTo(37.33, 1);
    // Sep 9 close 132,70 → Oct 9 close 154,34.
    expect(priceChangePctOverDays(closes, dates)).toBeCloseTo(16.31, 1);
  });

  it("is independent of buys/sells: only closes move it", () => {
    const dates = calendarDays("2026-09-09", 31);
    const closes = dates.map((_, i) => (i === 0 ? 100 : 110));
    // A doubled position size elsewhere has no input here by design.
    expect(priceChangePctOverDays(closes, dates)).toBeCloseTo(10, 5);
  });

  it("uses the last bar on/before the target across a weekend", () => {
    // Target = Sep 6 (Sunday) → baseline Friday Sep 4.
    const dates = ["2026-09-03", "2026-09-04", "2026-09-07", "2026-10-06"];
    const closes = [90, 100, 95, 125];
    expect(priceChangePctOverDays(closes, dates)).toBeCloseTo(25, 5);
  });

  it("hides the delta when the tape has a hole around the target", () => {
    // Nothing between Aug 1 and Oct 1: baseline would be >5 days stale.
    const dates = ["2026-08-01", "2026-10-01", "2026-10-09"];
    const closes = [50, 100, 110];
    expect(priceChangePctOverDays(closes, dates)).toBeNull();
  });

  it("hides the delta when history is shorter than 30 days", () => {
    const dates = tradingDays("2026-09-21", 15);
    const closes = dates.map((_, i) => 100 + i);
    expect(priceChangePctOverDays(closes, dates)).toBeNull();
  });

  it("returns null for missing, misaligned, unsorted or non-positive input", () => {
    const dates = calendarDays("2026-09-09", 31);
    const closes = dates.map(() => 100);
    expect(priceChangePctOverDays(closes, undefined)).toBeNull();
    expect(priceChangePctOverDays(closes, dates.slice(1))).toBeNull();
    expect(priceChangePctOverDays(closes, [...dates].reverse())).toBeNull();
    const zeroBase = [...closes];
    zeroBase[0] = 0;
    expect(priceChangePctOverDays(zeroBase, dates)).toBeNull();
  });

  it("converts both ends and hides when a display rate is missing", () => {
    const dates = calendarDays("2026-09-09", 31);
    const closes = dates.map((_, i) => (i === 0 ? 100 : 110));
    const thenDate = dates[0] ?? "";
    const nowDate = dates[30] ?? "";
    const rates = new Map<string, number>([
      [thenDate, 0.9],
      [nowDate, 0.8],
    ]);
    expect(
      priceChangePctOverDays(closes, dates, {
        toDisplay: (close, date) => {
          const rate = rates.get(date);
          return rate == null ? null : close * rate;
        },
      }),
    ).toBeCloseTo(((88 - 90) / 90) * 100, 5);
    rates.delete(nowDate);
    expect(
      priceChangePctOverDays(closes, dates, {
        toDisplay: (close, date) => {
          const rate = rates.get(date);
          return rate == null ? null : close * rate;
        },
      }),
    ).toBeNull();
  });

  it("asks FX only for foreign endpoint dates across 7d, 30d, and 90d windows", () => {
    const dates = calendarDays("2026-09-09", 31);
    const closes = dates.map(() => 10);
    const needs = allocationDeltaFxNeeds(
      [
        {
          marketValue: 10,
          quoteCurrency: "USD",
          sparklineCloses: closes,
          sparklineDates: dates,
        },
        {
          marketValue: 10,
          quoteCurrency: "EUR",
          sparklineCloses: closes,
          sparklineDates: dates,
        },
        {
          marketValue: 10,
          quoteCurrency: null,
          sparklineCloses: closes,
          sparklineDates: dates,
        },
        {
          marketValue: 0,
          quoteCurrency: "USD",
          sparklineCloses: closes,
          sparklineDates: dates,
        },
      ],
      "EUR",
    );
    expect(needs).toEqual([
      { currency: "USD", date: dates[23] },
      { currency: "USD", date: dates[30] },
      { currency: "USD", date: dates[0] },
    ]);
  });
});
