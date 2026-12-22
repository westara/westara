import { describe, expect, it } from "vitest";

import {
  buildAumSnapshotBreakdown,
  parseAumSnapshotBreakdown,
} from "@/lib/captain/reports/aum-snapshot-breakdown-shared";

describe("aum-snapshot-breakdown-shared", () => {
  it("round-trips invested vs cash", () => {
    const built = buildAumSnapshotBreakdown({
      cashAum: 12_345.678,
      investedAum: 88_000.004,
      positionCount: 14.2,
      refreshedAt: "2026-08-19T10:00:00.000Z",
    });
    expect(built.cashAum).toBe(12_345.68);
    expect(built.investedAum).toBe(88_000);
    expect(built.positionCount).toBe(14);
    expect(built.statementAum).toBeUndefined();
    expect(parseAumSnapshotBreakdown(built)).toEqual(built);
  });

  it("round-trips optional statementAum and clamps negative values", () => {
    const built = buildAumSnapshotBreakdown({
      cashAum: 5_000,
      investedAum: 40_000,
      statementAum: 1_222.456,
      positionCount: 6,
      refreshedAt: "2026-12-15T10:00:00.000Z",
    });
    expect(built.statementAum).toBe(1_222.46);
    expect(parseAumSnapshotBreakdown(built)).toEqual(built);
    expect(
      parseAumSnapshotBreakdown({
        ...built,
        statementAum: -10,
      })?.statementAum,
    ).toBeUndefined();
  });

  it("returns null for legacy refreshedAt-only snapshots", () => {
    expect(
      parseAumSnapshotBreakdown({ refreshedAt: "2026-08-01T00:00:00.000Z" }),
    ).toBeNull();
  });
});
