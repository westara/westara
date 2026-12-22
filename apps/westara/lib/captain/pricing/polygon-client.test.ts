import { describe, expect, it } from "vitest";

import {
  isPolygonRateLimitError,
  POLYGON_RATE_LIMIT_ERROR,
  polygonCalendarLookbackDays,
} from "@/lib/captain/pricing/polygon-client";

describe("polygon rate limit helpers", () => {
  it("detects polygon rate limit errors", () => {
    expect(isPolygonRateLimitError(new Error(POLYGON_RATE_LIMIT_ERROR))).toBe(
      true,
    );
    expect(isPolygonRateLimitError(new Error("other"))).toBe(false);
    expect(isPolygonRateLimitError("polygon_rate_limit")).toBe(false);
  });
});

describe("polygonCalendarLookbackDays", () => {
  it("covers 504 trading days with more than a calendar 534-day window", () => {
    expect(polygonCalendarLookbackDays(504)).toBeGreaterThan(534);
    expect(polygonCalendarLookbackDays(504)).toBeGreaterThanOrEqual(770);
  });
});
