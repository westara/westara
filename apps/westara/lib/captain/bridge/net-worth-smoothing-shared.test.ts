import { describe, expect, it } from "vitest";

import {
  BRIDGE_NET_WORTH_SERIES_PAD,
  BRIDGE_NET_WORTH_SERIES_VIEW_H,
} from "@/lib/captain/bridge/family-wealth-shared";
import {
  buildMonotoneSeriesPath,
  buildSmoothedNetWorthPaths,
  buildSmoothedNetWorthSeries,
  centredMean3,
  lttbIndices,
  nearestSmoothedNetWorthDay,
  netWorthDailyCloses,
  netWorthSmoothTarget,
} from "@/lib/captain/bridge/net-worth-smoothing-shared";

function ymd(start: string, offset: number): string {
  const d = new Date(`${start}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

/** Deterministic jagged series (no randomness in tests). */
function jagged(days: number): { values: number[]; dates: string[] } {
  const values: number[] = [];
  const dates: string[] = [];
  for (let i = 0; i < days; i++) {
    values.push(
      340_000 + 9000 * Math.sin(i / 7) + (i % 3 === 0 ? 2500 : -1800),
    );
    dates.push(ymd("2025-11-20", i));
  }
  return { values, dates };
}

function pathPoints(d: string): { x: number; y: number }[] {
  const nums = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    out.push({ x: nums[i] ?? 0, y: nums[i + 1] ?? 0 });
  }
  return out;
}

describe("net worth smoothing (PREMIUM-PASS §5)", () => {
  it("keeps the last value per calendar day", () => {
    const daily = netWorthDailyCloses(
      [1, 2, 3, 4, 5],
      ["2026-07-01", "2026-07-01", "2026-07-02", "2026-07-03", "2026-07-03"],
    );
    expect(daily.values).toEqual([2, 3, 5]);
    expect(daily.dates).toEqual(["2026-07-01", "2026-07-02", "2026-07-03"]);
  });

  it("centred 3-day mean pins the first and last value", () => {
    const mean = centredMean3([10, 40, 10, 40, 25]);
    expect(mean[0]).toBe(10);
    expect(mean.at(-1)).toBe(25);
    expect(mean[1]).toBe(20);
  });

  it("targets: raw at ≤80 days, 60 below ~90 days, 80 above", () => {
    expect(netWorthSmoothTarget(30)).toBeNull();
    expect(netWorthSmoothTarget(80)).toBeNull();
    expect(netWorthSmoothTarget(85)).toBe(60);
    expect(netWorthSmoothTarget(365)).toBe(80);
  });

  it("LTTB keeps first and last and returns the target count", () => {
    const { values } = jagged(365);
    const kept = lttbIndices(values, 80);
    expect(kept).toHaveLength(80);
    expect(kept[0]).toBe(0);
    expect(kept.at(-1)).toBe(364);
    expect([...kept].sort((a, b) => a - b)).toEqual(kept);
  });

  it("1y: ≤81 path points, end equals the real last close, start pinned", () => {
    const { values, dates } = jagged(365);
    const series = buildSmoothedNetWorthSeries(values, dates);
    expect(series).not.toBeNull();
    if (!series) return;
    expect(series.points.length).toBeLessThanOrEqual(81);
    expect(series.points.at(-1)?.value).toBe(values.at(-1));
    expect(series.points[0]?.value).toBe(values[0]);
    const paths = buildSmoothedNetWorthPaths(series.points);
    expect(paths).not.toBeNull();
  });

  it("30 days keeps every daily close (no LTTB)", () => {
    const { values, dates } = jagged(30);
    const series = buildSmoothedNetWorthSeries(values, dates);
    expect(series?.points).toHaveLength(30);
  });

  it("no drawn point or curve control overshoots the daily min/max band", () => {
    const { values, dates } = jagged(365);
    const series = buildSmoothedNetWorthSeries(values, dates);
    if (!series) throw new Error("series");
    const top = BRIDGE_NET_WORTH_SERIES_PAD.top;
    const floor =
      BRIDGE_NET_WORTH_SERIES_VIEW_H - BRIDGE_NET_WORTH_SERIES_PAD.bottom;
    for (const p of series.points) {
      expect(p.value).toBeGreaterThanOrEqual(series.min);
      expect(p.value).toBeLessThanOrEqual(series.max);
    }
    const d = buildMonotoneSeriesPath(series.points) ?? "";
    for (const pt of pathPoints(d)) {
      expect(pt.y).toBeGreaterThanOrEqual(top - 1e-6);
      expect(pt.y).toBeLessThanOrEqual(floor + 1e-6);
    }
  });

  it("monotone segments never leave the y-range of their two endpoints", () => {
    const pts = [
      { x: 0, y: 50 },
      { x: 10, y: 10 },
      { x: 20, y: 90 },
      { x: 30, y: 85 },
      { x: 40, y: 20 },
    ];
    const d = buildMonotoneSeriesPath(pts) ?? "";
    const segs = d.split("C").slice(1).map(pathPoints);
    segs.forEach((seg, i) => {
      const a = pts[i];
      const b = pts[i + 1];
      if (!a || !b) throw new Error("pts");
      const lo = Math.min(a.y, b.y) - 1e-6;
      const hi = Math.max(a.y, b.y) + 1e-6;
      for (const c of seg) {
        expect(c.y).toBeGreaterThanOrEqual(lo);
        expect(c.y).toBeLessThanOrEqual(hi);
      }
    });
  });

  it("scrub maps a view x to the nearest daily index (raw close)", () => {
    expect(nearestSmoothedNetWorthDay(31, 0)).toBe(0);
    expect(nearestSmoothedNetWorthDay(31, 320)).toBe(30);
    expect(nearestSmoothedNetWorthDay(31, 160)).toBe(15);
  });
});
