import { describe, expect, it } from "vitest";

import {
  btcAumFromSeriesPoint,
  buildBridgeTreasurySleeveSparks,
  cashAumFromSeriesPoint,
  equitiesAumFromSeriesPoint,
  overlayLiveTreasurySleeveTape,
} from "@/lib/captain/bridge/bridge-treasury-spark-shared";
import type { AumSeriesPoint } from "@/lib/captain/reports/aum-series-shared";

function point(
  date: string,
  totalAum: number,
  extras: Partial<AumSeriesPoint> = {},
): AumSeriesPoint {
  return {
    date,
    totalAum,
    dayChange: null,
    dayChangePct: null,
    ...extras,
  };
}

describe("sleeve EUR from AUM tape", () => {
  it("reads cash when breakdown is present", () => {
    expect(
      cashAumFromSeriesPoint(point("2026-08-01", 100, { cashAum: 20 })),
    ).toBe(20);
    expect(cashAumFromSeriesPoint(point("2026-08-01", 100))).toBeNull();
  });

  it("derives BTC from weight × total", () => {
    expect(
      btcAumFromSeriesPoint(point("2026-08-01", 400_000, { btcWeight: 25 })),
    ).toBe(100_000);
    expect(btcAumFromSeriesPoint(point("2026-08-01", 400_000))).toBeNull();
  });

  it("derives equities from invested − BTC, not from total alone", () => {
    expect(
      equitiesAumFromSeriesPoint(
        point("2026-08-01", 400_000, {
          cashAum: 50_000,
          investedAum: 350_000,
          btcWeight: 25,
        }),
      ),
    ).toBe(250_000);
    expect(
      equitiesAumFromSeriesPoint(
        point("2026-08-01", 400_000, { investedAum: 350_000 }),
      ),
    ).toBeNull();
  });
});

describe("buildBridgeTreasurySleeveSparks", () => {
  it("hides a sleeve with fewer than two known points", () => {
    const sparks = buildBridgeTreasurySleeveSparks([
      point("2026-08-01", 100, { cashAum: 20, btcWeight: 10, investedAum: 80 }),
    ]);
    expect(sparks.cash).toBeNull();
    expect(sparks.btc).toBeNull();
    expect(sparks.equities).toBeNull();
  });

  it("keeps independent series when cash split is missing on some days", () => {
    const sparks = buildBridgeTreasurySleeveSparks([
      point("2026-08-01", 100, { btcWeight: 10 }),
      point("2026-08-02", 110, {
        cashAum: 20,
        investedAum: 90,
        btcWeight: 10,
      }),
      point("2026-08-03", 120, {
        cashAum: 22,
        investedAum: 98,
        btcWeight: 12,
      }),
    ]);
    expect(sparks.btc).toHaveLength(3);
    expect(sparks.cash).toHaveLength(2);
    expect(sparks.equities).toHaveLength(2);
  });
});

describe("overlayLiveTreasurySleeveTape", () => {
  it("pins today to live sleeve EUR", () => {
    const tape = overlayLiveTreasurySleeveTape(
      [
        point("2026-08-11", 400_000, { cashAum: 40_000, btcWeight: 20 }),
        point("2026-08-12", 401_000, { cashAum: 41_000, btcWeight: 20 }),
      ],
      { cashAum: 50_000, btcAum: 90_000, equitiesAum: 270_000 },
      "2026-08-12",
    );
    expect(tape.at(-1)?.cashAum).toBe(50_000);
    expect(tape.at(-1)?.btcWeight).toBeCloseTo((90_000 / 410_000) * 100);
    expect(tape.at(-1)?.investedAum).toBe(360_000);
  });
});
