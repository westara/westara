import { describe, expect, it } from "vitest";

import {
  buildImportStatsSnapshot,
  buildImportTips,
  clampImportStatsWindowDays,
  computeImportSuccessRate,
  deriveImportHealthStatus,
  formatDurationMs,
  formatImportSuccessRate,
  medianNumber,
  pickImportNextAction,
} from "@/lib/ops/import-stats-shared";

describe("import-stats-shared", () => {
  it("clamps window days", () => {
    expect(clampImportStatsWindowDays(7)).toBe(7);
    expect(clampImportStatsWindowDays(0)).toBe(1);
    expect(clampImportStatsWindowDays(200)).toBe(90);
    expect(clampImportStatsWindowDays(Number.NaN)).toBe(7);
  });

  it("computes success rate", () => {
    expect(computeImportSuccessRate(9, 1)).toBeCloseTo(0.9);
    expect(computeImportSuccessRate(0, 0)).toBeNull();
    expect(computeImportSuccessRate(0, 3)).toBe(0);
  });

  it("median of samples", () => {
    expect(medianNumber([])).toBeNull();
    expect(medianNumber([10])).toBe(10);
    expect(medianNumber([10, 30])).toBe(20);
    expect(medianNumber([1, 2, 3])).toBe(2);
  });

  it("derives health from fail rate and backlog", () => {
    expect(
      deriveImportHealthStatus({
        completed: 10,
        failed: 0,
        inFlight: 0,
        jobs: 10,
      }),
    ).toBe("ok");
    expect(
      deriveImportHealthStatus({
        completed: 8,
        failed: 2,
        inFlight: 0,
        jobs: 10,
      }),
    ).toBe("warn");
    expect(
      deriveImportHealthStatus({
        completed: 5,
        failed: 5,
        inFlight: 0,
        jobs: 10,
      }),
    ).toBe("error");
    expect(
      deriveImportHealthStatus({
        completed: 0,
        failed: 0,
        inFlight: 6,
        jobs: 6,
      }),
    ).toBe("warn");
  });

  it("ranks failed imports as next action", () => {
    const snap = buildImportStatsSnapshot({
      asOf: "2026-08-08T12:00:00.000Z",
      windowDays: 7,
      windowStart: "2026-08-01T12:00:00.000Z",
      byStatus: [
        { status: "completed", count: 0 },
        { status: "failed", count: 4 },
      ],
      portfolioImporters: 2,
      portfolioRowsImported: 0,
      durationMsSamples: [],
      bankImporters: 0,
      bankImportedLines: 0,
    });
    const tips = buildImportTips(snap);
    expect(pickImportNextAction(tips)?.id).toBe("import-failed");
  });

  it("is quiet when the window has no failures", () => {
    const snap = buildImportStatsSnapshot({
      asOf: "2026-08-08T12:00:00.000Z",
      windowDays: 7,
      windowStart: "2026-08-01T12:00:00.000Z",
      byStatus: [{ status: "completed", count: 9 }],
      portfolioImporters: 4,
      portfolioRowsImported: 1200,
      durationMsSamples: [1000],
      bankImporters: 1,
      bankImportedLines: 20,
    });
    expect(pickImportNextAction(buildImportTips(snap))).toBeNull();
  });

  it("builds snapshot detail without PII", () => {
    const snap = buildImportStatsSnapshot({
      asOf: "2026-08-08T12:00:00.000Z",
      windowDays: 7,
      windowStart: "2026-08-01T12:00:00.000Z",
      byStatus: [
        { status: "completed", count: 9 },
        { status: "failed", count: 1 },
      ],
      portfolioImporters: 4,
      portfolioRowsImported: 1200,
      durationMsSamples: [1000, 2000, 3000],
      bankImporters: 2,
      bankImportedLines: 40,
    });
    expect(snap.portfolioJobs).toBe(10);
    expect(snap.portfolioSuccessRate).toBeCloseTo(0.9);
    expect(snap.portfolioMedianDurationMs).toBe(2000);
    expect(snap.status).toBe("ok");
    expect(snap.detail).toMatch(/Portfolio 10 jobs/);
    expect(snap.detail).toMatch(/Bank file 2 importers/);
    expect(snap.detail).not.toMatch(/\.csv|user@|EUR/);
  });

  it("formats rates and durations for UI", () => {
    expect(formatImportSuccessRate(0.912)).toBe("91\u00a0%");
    expect(formatImportSuccessRate(null)).toBe("—");
    expect(formatDurationMs(450)).toBe("450ms");
    expect(formatDurationMs(2500)).toBe("2.5s");
    expect(formatDurationMs(null)).toBe("—");
  });
});
