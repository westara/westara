import { describe, expect, it } from "vitest";

import {
  buildCapacityBaselineReport,
  capacityDbRoleRejectionMessage,
  formatCapacityBaselineReport,
  isCapacityDbRoleSafe,
  percentileSorted,
  projectLinearMs,
  statsFromDurations,
} from "./capacity-baseline-shared";

describe("isCapacityDbRoleSafe", () => {
  it("rejects captain_app and empty", () => {
    expect(isCapacityDbRoleSafe("captain_app")).toBe(false);
    expect(isCapacityDbRoleSafe("")).toBe(false);
    expect(isCapacityDbRoleSafe(null)).toBe(false);
  });

  it("accepts owner-style roles", () => {
    expect(isCapacityDbRoleSafe("neondb_owner")).toBe(true);
    expect(isCapacityDbRoleSafe("postgres")).toBe(true);
  });

  it("explains captain_app rejection", () => {
    expect(capacityDbRoleRejectionMessage("captain_app")).toMatch(/FORCE RLS/i);
  });
});

describe("percentileSorted", () => {
  it("returns null for empty", () => {
    expect(percentileSorted([], 0.95)).toBeNull();
  });

  it("computes p95 on small samples", () => {
    const sorted = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    expect(percentileSorted(sorted, 0.5)).toBe(50);
    expect(percentileSorted(sorted, 0.95)).toBe(100);
  });
});

describe("statsFromDurations", () => {
  it("ignores invalid numbers", () => {
    const s = statsFromDurations("cron.price_refresh", [
      100,
      Number.NaN,
      -1,
      200,
    ]);
    expect(s.samples).toBe(2);
    expect(s.p50Ms).toBe(100);
    expect(s.maxMs).toBe(200);
  });
});

describe("projectLinearMs", () => {
  it("scales linearly", () => {
    expect(projectLinearMs(10_000, 50, 300)).toBe(60_000);
  });

  it("returns null without baseline", () => {
    expect(projectLinearMs(null, 10, 300)).toBeNull();
    expect(projectLinearMs(100, 0, 300)).toBeNull();
  });
});

describe("buildCapacityBaselineReport", () => {
  it("flags red-line when refresh p95 exceeds budget fraction", () => {
    const report = buildCapacityBaselineReport({
      measuredAt: "2026-08-04T00:00:00.000Z",
      fleets: {
        usersWithHoldings: 40,
        holdingRows: 400,
        avgSymbolsPerUser: 10,
        maxSymbolsPerUser: 80,
      },
      cron: [
        statsFromDurations(
          "cron.price_refresh",
          Array.from({ length: 20 }, () => 210_000),
        ),
      ],
      refreshTimeoutMs: 300_000,
      redLineRatio: 200 / 300,
    });
    expect(report.redLine.refreshP95RedLineMs).toBe(200_000);
    expect(report.redLine.refreshExceedsRedLine).toBe(true);
    expect(report.projections.linearAt300FleetsRefreshP95Ms).toBeGreaterThan(
      200_000,
    );
    expect(formatCapacityBaselineReport(report)).toContain("usersWithHoldings");
  });
});
