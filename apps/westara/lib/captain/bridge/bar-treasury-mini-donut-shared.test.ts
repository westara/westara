import { describe, expect, it } from "vitest";

import {
  buildBarTreasuryDonutSegments,
  treasuryDonutSlicePath,
} from "@/lib/captain/bridge/bar-treasury-mini-donut-shared";
import {
  TREASURY_RING_START_DEG,
  treasuryRingShareFromDeg,
} from "@/lib/captain/bridge/treasury-ring-order-shared";

describe("buildBarTreasuryDonutSegments", () => {
  it("orders equities → cash → btc clockwise", () => {
    const segments = buildBarTreasuryDonutSegments({
      equitiesPct: 50,
      cashPct: 10,
      btcPct: 40,
    });
    expect(segments.map((s) => s.key)).toEqual(["equities", "cash", "btc"]);
    expect(segments[0]?.startAngle).toBe(TREASURY_RING_START_DEG);
    expect(TREASURY_RING_START_DEG).toBe(-90);
    expect(treasuryRingShareFromDeg(TREASURY_RING_START_DEG)).toBeCloseTo(0.75);
    expect(segments.at(-1)?.endAngle).toBeCloseTo(270, 0);
  });

  it("returns empty array when all buckets are zero", () => {
    expect(
      buildBarTreasuryDonutSegments({
        equitiesPct: 0,
        cashPct: 0,
        btcPct: 0,
      }),
    ).toEqual([]);
  });

  it("draws XBT only when its weight is positive", () => {
    expect(
      buildBarTreasuryDonutSegments({
        equitiesPct: 50,
        cashPct: 10,
        btcPct: 40,
        xbtPct: 0,
      }).map((segment) => segment.key),
    ).toEqual(["equities", "cash", "btc"]);
    expect(
      buildBarTreasuryDonutSegments({
        equitiesPct: 40,
        cashPct: 10,
        btcPct: 30,
        xbtPct: 20,
      }).map((segment) => segment.key),
    ).toEqual(["equities", "cash", "btc", "xbt"]);
  });

  it("handles a single bucket", () => {
    const segments = buildBarTreasuryDonutSegments({
      equitiesPct: 0,
      cashPct: 100,
      btcPct: 0,
    });
    expect(segments).toHaveLength(1);
    expect(segments[0]?.key).toBe("cash");
  });
});

describe("treasuryDonutSlicePath", () => {
  it("returns a closed path for a partial slice", () => {
    const path = treasuryDonutSlicePath(8, 8, 7, 4, -90, 0);
    expect(path.startsWith("M ")).toBe(true);
    expect(path.endsWith("Z")).toBe(true);
  });
});
