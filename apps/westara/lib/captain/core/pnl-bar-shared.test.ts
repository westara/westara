import { describe, expect, it } from "vitest";

import {
  computeMaxAbsPnl,
  pnlBarFillPct,
} from "@/lib/captain/core/pnl-bar-shared";

describe("computeMaxAbsPnl", () => {
  it("returns largest absolute value", () => {
    expect(computeMaxAbsPnl([100, -250, 50, null])).toBe(250);
  });

  it("returns 0 for empty or all-null input", () => {
    expect(computeMaxAbsPnl([])).toBe(0);
    expect(computeMaxAbsPnl([null, undefined])).toBe(0);
  });
});

describe("pnlBarFillPct", () => {
  it("scales fill to max absolute value", () => {
    expect(pnlBarFillPct(50, 100)).toBe(50);
    expect(pnlBarFillPct(-100, 100)).toBe(100);
  });

  it("caps at 100 and handles edge cases", () => {
    expect(pnlBarFillPct(200, 100)).toBe(100);
    expect(pnlBarFillPct(null, 100)).toBe(0);
    expect(pnlBarFillPct(10, 0)).toBe(0);
  });
});
