import { describe, expect, it } from "vitest";

import { classifyDriftRow } from "@/lib/captain/fleet/holdings-reconcile";

describe("classifyDriftRow", () => {
  it("flags healable drift when logbook and holdings qty differ", () => {
    const row = classifyDriftRow({
      accountId: "acc-1",
      symbol: "AAPL",
      holdingsQty: 10,
      logbookQty: 8,
      eventCount: 3,
    });
    expect(row.mismatch).toBe(true);
    expect(row.healable).toBe(true);
  });

  it("does not heal orphan holdings without logbook events", () => {
    const row = classifyDriftRow({
      accountId: "acc-1",
      symbol: "AAPL",
      holdingsQty: 10,
      logbookQty: 0,
      eventCount: 0,
    });
    expect(row.mismatch).toBe(true);
    expect(row.healable).toBe(false);
  });

  it("reports no mismatch when quantities align", () => {
    const row = classifyDriftRow({
      accountId: "acc-1",
      symbol: "AAPL",
      holdingsQty: 5,
      logbookQty: 5,
      eventCount: 2,
    });
    expect(row.mismatch).toBe(false);
    expect(row.healable).toBe(false);
  });
});
