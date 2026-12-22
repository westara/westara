import { describe, expect, it } from "vitest";

import { resolveBridgeOpenPnl } from "@/lib/captain/bridge/bridge-pnl-kpi-shared";

describe("resolveBridgeOpenPnl", () => {
  it("returns pnl when cost basis is known", () => {
    expect(
      resolveBridgeOpenPnl({
        totalUnrealizedPnlBase: 12_500,
        totalUnrealizedPnlPct: 8.2,
        totalCostBasisBase: 150_000,
      }),
    ).toEqual({ pnl: 12_500, pct: 8.2 });
  });

  it("returns null when cost basis is missing", () => {
    expect(
      resolveBridgeOpenPnl({
        totalUnrealizedPnlBase: 200_000,
        totalUnrealizedPnlPct: 100,
        totalCostBasisBase: 0,
      }),
    ).toBeNull();
  });

  it("returns null for non-finite values", () => {
    expect(
      resolveBridgeOpenPnl({
        totalUnrealizedPnlBase: Number.NaN,
        totalUnrealizedPnlPct: 1,
        totalCostBasisBase: 10,
      }),
    ).toBeNull();
  });
});
