import { describe, expect, it } from "vitest";

import {
  budgetForecastNetFrame,
  budgetForecastSparkPoints,
  budgetForecastSparkValues,
  budgetForecastSparkZeroY,
} from "@/lib/captain/budget/budget-forecast-sparkline";

describe("budgetForecastSparkValues", () => {
  it("fills January through December and treats gaps as zero", () => {
    expect(budgetForecastSparkValues({ 1: 10, 7: 40 })).toEqual([
      10, 0, 0, 0, 0, 0, 40, 0, 0, 0, 0, 0,
    ]);
  });
});

describe("budgetForecastSparkPoints", () => {
  it("draws a flat plan as one height and a spike above it", () => {
    const flat = budgetForecastSparkPoints([20, 20, 20], 60, 20);
    expect(flat[0]?.y).toBeCloseTo(flat[1]?.y ?? 0);
    expect(flat[0]?.y).toBeCloseTo(flat[2]?.y ?? 0);

    const spiked = budgetForecastSparkPoints([20, 80, 20], 60, 20);
    expect(spiked[1]?.y).toBeLessThan(spiked[0]?.y ?? 0);
  });

  it("keeps zero below a positive plan", () => {
    const values = [10, 10, 30];
    const points = budgetForecastSparkPoints(values, 60, 20);
    const zeroY = budgetForecastSparkZeroY(values, 60, 20);
    expect(zeroY).not.toBeNull();
    expect(zeroY ?? 0).toBeGreaterThan(points[0]?.y ?? 0);
  });
});

describe("budgetForecastNetFrame", () => {
  it("keeps a year that stays below zero under the baseline", () => {
    const frame = budgetForecastNetFrame([-8000, -2000, -9000], 120, 40);
    expect(frame?.side).toBe("below");
    expect(frame?.points.every((point) => point.y > (frame?.zeroY ?? 0))).toBe(
      true,
    );
    const spike = frame?.points[1];
    const trough = frame?.points[2];
    expect(spike && trough ? spike.y < trough.y : false).toBe(true);
  });

  it("keeps a year that stays above zero over the baseline", () => {
    const frame = budgetForecastNetFrame([1000, 4000, 2000], 120, 40);
    expect(frame?.side).toBe("above");
    expect(frame?.points.every((point) => point.y < (frame?.zeroY ?? 0))).toBe(
      true,
    );
  });

  it("lets a year that changes sign cross the baseline", () => {
    const frame = budgetForecastNetFrame([-4000, 1500, -2000], 120, 40);
    expect(frame?.side).toBe("cross");
    const above = frame?.points[1];
    const below = frame?.points[0];
    expect(
      above && below
        ? above.y < (frame?.zeroY ?? 0) && below.y > (frame?.zeroY ?? 0)
        : false,
    ).toBe(true);
  });
});
