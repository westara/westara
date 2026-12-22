import { describe, expect, it } from "vitest";

import {
  billableBranchHoursFromBuckets,
  buildCostSnapshotReport,
  byteHoursToGbMonths,
  consumptionLookbackWindow,
  cuSecondsToCuHours,
  dailyCuHoursFromBuckets,
  defaultBillingWindow,
  estimateProjectCost,
  freeChildBranchAllowance,
  hoursBetweenIso,
  NEON_PUBLIC_TRANSFER_ALLOWANCE_GB,
  neonPublicTransferAllowanceGb,
  normalizeNeonPlanId,
  projectDetailToConsumption,
  projectNeonMonthUsd,
} from "./neon-cost-snapshot-shared";

describe("neon-cost-snapshot-shared conversions", () => {
  it("scales public transfer allowance per project", () => {
    expect(neonPublicTransferAllowanceGb(0)).toBe(
      NEON_PUBLIC_TRANSFER_ALLOWANCE_GB,
    );
    expect(neonPublicTransferAllowanceGb(1)).toBe(
      NEON_PUBLIC_TRANSFER_ALLOWANCE_GB,
    );
    expect(neonPublicTransferAllowanceGb(2)).toBe(
      NEON_PUBLIC_TRANSFER_ALLOWANCE_GB * 2,
    );
  });

  it("converts CU-seconds to CU-hours", () => {
    expect(cuSecondsToCuHours(500_000)).toBeCloseTo(500_000 / 3600, 6);
  });

  it("converts byte-hours to GB-months (Neon example)", () => {
    // 2 GB for full 31-day month → 2.0 GB-months
    const byteHours = 2_000_000_000 * 744;
    expect(byteHoursToGbMonths(byteHours)).toBeCloseTo(2, 6);
  });

  it("normalizes plan ids", () => {
    expect(normalizeNeonPlanId("Scale")).toBe("scale");
    expect(normalizeNeonPlanId(undefined)).toBe("launch");
    expect(normalizeNeonPlanId("agent")).toBe("agent");
  });

  it("computes free child branch allowance", () => {
    expect(freeChildBranchAllowance("launch", 24)).toBe(9 * 24);
    expect(freeChildBranchAllowance("scale", 24)).toBe(24 * 24);
  });

  it("hoursBetweenIso", () => {
    expect(
      hoursBetweenIso("2026-02-04T00:00:00Z", "2026-02-04T01:00:00Z"),
    ).toBe(1);
    expect(
      hoursBetweenIso("2026-02-04T00:00:00Z", "2026-02-05T00:00:00Z"),
    ).toBe(24);
  });
});

describe("branch allowance (Neon daily example)", () => {
  it("12 children one day on Launch → 72 billable branch-hours", () => {
    // API value 288 for one day; free = 9*24 = 216; billable = 72
    const billable = billableBranchHoursFromBuckets(
      [
        {
          timeframeStart: "2026-02-04T00:00:00Z",
          timeframeEnd: "2026-02-05T00:00:00Z",
          metrics: { extra_branches_month: 288 },
        },
      ],
      "launch",
    );
    expect(billable).toBe(72);
  });
});

describe("estimateProjectCost", () => {
  it("matches Neon compute example on Scale", () => {
    const lines = estimateProjectCost({
      projectId: "p1",
      periodPlanRaw: "scale",
      buckets: [
        {
          timeframeStart: "2026-03-01T00:00:00Z",
          timeframeEnd: "2026-04-01T00:00:00Z",
          metrics: { compute_unit_seconds: 500_000 },
        },
      ],
    });
    expect(lines.units.cuHours).toBeCloseTo(138.89, 1);
    expect(lines.costUsd.compute).toBeCloseTo(138.89 * 0.222, 1);
  });

  it("applies 500 GB public transfer allowance per project", () => {
    const bytes = (NEON_PUBLIC_TRANSFER_ALLOWANCE_GB + 10) * 1_000_000_000;
    const lines = estimateProjectCost({
      projectId: "p1",
      periodPlanRaw: "launch",
      buckets: [
        {
          timeframeStart: "2026-03-01T00:00:00Z",
          timeframeEnd: "2026-04-01T00:00:00Z",
          metrics: { public_network_transfer_bytes: bytes },
        },
      ],
    });
    expect(lines.units.publicTransferGb).toBeCloseTo(510, 5);
    expect(lines.units.billablePublicTransferGb).toBeCloseTo(10, 5);
    expect(lines.costUsd.publicTransfer).toBeCloseTo(1.0, 5);
  });

  it("sums multi-bucket metrics", () => {
    const lines = estimateProjectCost({
      projectId: "p1",
      periodPlanRaw: "launch",
      buckets: [
        {
          timeframeStart: "2026-03-01T00:00:00Z",
          timeframeEnd: "2026-03-02T00:00:00Z",
          metrics: { compute_unit_seconds: 3600 },
        },
        {
          timeframeStart: "2026-03-02T00:00:00Z",
          timeframeEnd: "2026-03-03T00:00:00Z",
          metrics: { compute_unit_seconds: 7200 },
        },
      ],
    });
    expect(lines.units.cuHours).toBeCloseTo(3, 6);
  });
});

describe("buildCostSnapshotReport", () => {
  it("aggregates project totals", () => {
    const report = buildCostSnapshotReport({
      from: "2026-03-01T00:00:00Z",
      to: "2026-04-01T00:00:00Z",
      granularity: "daily",
      source: "consumption_v2",
      planDefault: "launch",
      projects: [
        {
          projectId: "a",
          periodPlan: "launch",
          buckets: [
            {
              timeframeStart: "2026-03-01T00:00:00Z",
              timeframeEnd: "2026-03-02T00:00:00Z",
              metrics: { compute_unit_seconds: 3600 },
            },
          ],
        },
        {
          projectId: "b",
          periodPlan: "launch",
          buckets: [
            {
              timeframeStart: "2026-03-01T00:00:00Z",
              timeframeEnd: "2026-03-02T00:00:00Z",
              metrics: { compute_unit_seconds: 3600 },
            },
          ],
        },
      ],
    });
    expect(report.totals.cuHours).toBeCloseTo(2, 6);
    expect(report.projects).toHaveLength(2);
  });
});

describe("projectDetailToConsumption", () => {
  it("maps free-plan project fields", () => {
    const c = projectDetailToConsumption({
      projectId: "proj",
      computeTimeSeconds: 7200,
      dataStorageBytesHour: 1e12,
      dataTransferBytes: 5e9,
      periodStart: "2026-03-01T00:00:00Z",
      periodEnd: "2026-03-15T00:00:00Z",
    });
    expect(c.projectId).toBe("proj");
    expect(c.buckets[0]?.metrics.compute_unit_seconds).toBe(7200);
    expect(c.buckets[0]?.metrics.public_network_transfer_bytes).toBe(5e9);
  });
});

describe("defaultBillingWindow", () => {
  it("starts at UTC month start", () => {
    const now = new Date("2026-03-15T12:00:00.000Z");
    const { from, to } = defaultBillingWindow(now);
    expect(from).toBe("2026-03-01T00:00:00.000Z");
    expect(to).toBe(now.toISOString());
  });
});

describe("history helpers", () => {
  it("looks back N days", () => {
    const now = new Date("2026-03-15T12:00:00.000Z");
    const { from, to } = consumptionLookbackWindow(now, 30);
    expect(to).toBe(now.toISOString());
    expect(from).toBe("2026-02-13T12:00:00.000Z");
  });

  it("sums CU-hours by UTC day", () => {
    const series = dailyCuHoursFromBuckets([
      {
        timeframeStart: "2026-09-01T00:00:00Z",
        timeframeEnd: "2026-09-02T00:00:00Z",
        metrics: { compute_unit_seconds: 3600 },
      },
      {
        timeframeStart: "2026-09-02T00:00:00Z",
        timeframeEnd: "2026-09-03T00:00:00Z",
        metrics: { compute_unit_seconds: 7200 },
      },
    ]);
    expect(series).toEqual([
      { day: "2026-09-01", cuHours: 1 },
      { day: "2026-09-02", cuHours: 2 },
    ]);
  });

  it("projects MTD spend across a 744-hour Neon month", () => {
    expect(projectNeonMonthUsd(24, 248)).toBeCloseTo(72, 6);
  });
});
