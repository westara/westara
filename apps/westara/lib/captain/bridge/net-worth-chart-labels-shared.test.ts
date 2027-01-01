import { describe, expect, it } from "vitest";

import { netWorthChartLabels } from "@/lib/captain/bridge/net-worth-chart-labels-shared";
import { buildSmoothedNetWorthSeries } from "@/lib/captain/bridge/net-worth-smoothing-shared";

const SIZE = { width: 700, height: 176 };

function labels(values: number[], size = SIZE) {
  const smooth = buildSmoothedNetWorthSeries(values, []);
  if (!smooth) throw new Error("series");
  return netWorthChartLabels(smooth, size);
}

const byKind = (values: number[], size = SIZE) =>
  Object.fromEntries(labels(values, size).map((l) => [l.kind, l]));

describe("netWorthChartLabels", () => {
  it("prints the raw high, low and average where they are", () => {
    const { high, low, mean } = byKind([100, 104, 120, 112, 90, 98, 100]);
    expect(high).toMatchObject({ value: 120, side: "above", align: "center" });
    expect(low).toMatchObject({ value: 90, side: "below", align: "center" });
    expect(high?.y).toBeLessThan(mean?.y ?? 0);
    expect(low?.y).toBeGreaterThan(mean?.y ?? 100);
    expect(mean?.value).toBeCloseTo(724 / 7);
  });

  it("keeps the text inside the card at both ends", () => {
    const { high, low } = byKind([90, 95, 100, 105, 110]);
    expect(low).toMatchObject({ x: 0, align: "start" });
    expect(high).toMatchObject({ x: 320, align: "end" });
  });

  it("puts the average on the side of its line the curve leaves free", () => {
    // Ends high: the right end has room below the line only.
    const { mean } = byKind([90, 92, 91, 94, 100, 108, 112, 111, 112]);
    expect(mean).toBeDefined();
    if (mean?.align === "end") expect(mean.side).toBe("below");
    else expect(mean?.side).toBe("above");
  });

  it("leaves the average out when the curve crosses everywhere", () => {
    const zigzag = Array.from({ length: 40 }, (_, i) => (i % 8 < 4 ? 90 : 110));
    expect(
      labels(zigzag, { width: 300, height: 60 }).map((l) => l.kind),
    ).toEqual(["high", "low"]);
  });

  it("prints nothing for a flat line or before the plot is measured", () => {
    expect(labels([100, 100, 100])).toEqual([]);
    expect(labels([100, 110], { width: 0, height: 0 })).toEqual([]);
  });
});

describe("high and low text", () => {
  it("clears the line next to a peak on a plateau", () => {
    const plateau = [118, 119, 119, 120, 121, 100, 92, 91, 90, 95, 96, 97];
    const smooth = buildSmoothedNetWorthSeries(plateau, []);
    // Narrow enough that the text reaches over the day before the peak.
    const { high, low } = byKind(plateau, { width: 400, height: 176 });
    const ys = smooth?.points.map((p) => p.y) ?? [];
    expect(high?.y).toBeCloseTo(Math.min(...ys));
    expect(low?.y).toBeCloseTo(Math.max(...ys));
  });
});
