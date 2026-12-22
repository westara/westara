import { describe, expect, it } from "vitest";

import {
  formatFxReferenceDate,
  shouldShowFxStaleLine,
} from "@/lib/captain/fleet/market-value-fx-shared";

describe("formatFxReferenceDate", () => {
  it("formats an ISO observation date per locale without time-zone drift", () => {
    expect(formatFxReferenceDate("2026-12-17", "de-DE")).toContain("17");
    expect(formatFxReferenceDate("2026-12-17", "en-US")).toContain("17");
  });
  it("returns null for empty or malformed input", () => {
    expect(formatFxReferenceDate(null, "de-DE")).toBeNull();
    expect(formatFxReferenceDate("17.12.2026", "de-DE")).toBeNull();
  });
});

describe("shouldShowFxStaleLine", () => {
  it("hides the stale line for an ECB reference rate", () => {
    expect(
      shouldShowFxStaleLine(true, {
        source: "ecb_reference",
        asOfDate: "2026-12-17",
        stale: true,
      }),
    ).toBe(false);
  });
  it("keeps it for real stale rates and hides it when fresh", () => {
    expect(shouldShowFxStaleLine(true, null)).toBe(true);
    expect(
      shouldShowFxStaleLine(false, {
        source: "db",
        asOfDate: "2026-12-10",
        stale: true,
      }),
    ).toBe(true);
    expect(shouldShowFxStaleLine(false, null)).toBe(false);
    expect(shouldShowFxStaleLine(undefined, undefined)).toBe(false);
  });
});
