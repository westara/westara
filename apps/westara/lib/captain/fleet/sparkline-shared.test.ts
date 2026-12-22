import { describe, expect, it } from "vitest";

import {
  buildSparklineAreaPoints,
  buildSparklinePolyline,
  SPARKLINE_POINTS,
  sparklineInstrumentKey,
  sparklineTrend,
} from "@/lib/captain/fleet/sparkline-shared";

describe("SPARKLINE_POINTS", () => {
  it("targets ~6 months of trading days", () => {
    expect(SPARKLINE_POINTS).toBe(126);
  });
});

describe("sparklineInstrumentKey", () => {
  it("combines symbol and asset class", () => {
    expect(sparklineInstrumentKey("AAPL", "us_equity")).toBe("AAPL:us_equity");
  });
});

describe("buildSparklinePolyline", () => {
  it("returns null for fewer than two points", () => {
    expect(buildSparklinePolyline([])).toBeNull();
    expect(buildSparklinePolyline([100])).toBeNull();
  });

  it("returns start and end coordinates", () => {
    const points = buildSparklinePolyline([10, 20], 64, 20);
    expect(points).toContain("0.00,20.00");
    expect(points).toContain("64.00,0.00");
  });
});

describe("buildSparklineAreaPoints", () => {
  it("closes the line on the baseline", () => {
    expect(buildSparklineAreaPoints([10], 64, 20)).toBeNull();
    expect(buildSparklineAreaPoints([10, 20], 64, 20)).toBe(
      "0.00,20.00 64.00,0.00 64.00,20.00 0.00,20.00",
    );
  });
});

describe("sparklineTrend", () => {
  it("detects up, down, and flat trends", () => {
    expect(sparklineTrend([1, 2, 3])).toBe("up");
    expect(sparklineTrend([3, 2, 1])).toBe("down");
    expect(sparklineTrend([5, 5, 5])).toBe("flat");
  });
});
