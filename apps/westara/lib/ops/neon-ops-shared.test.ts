import { describe, expect, it } from "vitest";

import {
  avgCuFromHours,
  buildNeonDeepLinks,
  buildNeonOptimizationTips,
  defaultNeonWakeMap,
  mergeNeonPostureKeepingRuntime,
  mixUsdFromProjectLines,
  type NeonOpsPostureReport,
  neonComputeConsoleUrl,
  neonWindowHours,
  pickNeonNextAction,
  resolveNeonOpsStatus,
  resolveNeonOpsUsagePosture,
  shouldShowNeonUsageStrip,
  sortNeonOptimizationTips,
} from "./neon-ops-shared";

const baseConfig = {
  apiKeyConfigured: true,
  orgIdConfigured: true,
  projectIdConfigured: true,
  consumptionReady: true,
};

describe("neon-ops-shared tips", () => {
  it("flags missing API config", () => {
    const tips = buildNeonOptimizationTips({
      config: {
        ...baseConfig,
        apiKeyConfigured: false,
        orgIdConfigured: false,
        consumptionReady: false,
      },
      app: {
        priceCacheAgeMinutes: 5,
        priceCacheStaleForHealth: false,
        lastPriceCronSkipped: false,
        marketActiveNow: true,
      },
      cuHours: null,
      windowHours: null,
      publicTransferGb: null,
      billableBranchMonths: null,
      instantRestoreGbMonths: null,
      consumptionError: null,
    });
    expect(tips.some((t) => t.id === "configure-neon-api")).toBe(true);
  });

  it("flags owner runtime role and pending migrations", () => {
    const tips = buildNeonOptimizationTips({
      config: baseConfig,
      app: {
        priceCacheAgeMinutes: 5,
        priceCacheStaleForHealth: false,
        lastPriceCronSkipped: null,
        marketActiveNow: true,
      },
      health: {
        status: "error",
        db: "ok",
        migrationsOk: false,
        schemaOk: true,
        envOk: true,
        databaseRole: "neondb_owner",
        priceCacheStale: false,
      },
      cuHours: null,
      windowHours: null,
      publicTransferGb: null,
      billableBranchMonths: null,
      instantRestoreGbMonths: null,
      consumptionError: null,
    });
    expect(tips.some((t) => t.id === "owner-role")).toBe(true);
    expect(tips.some((t) => t.id === "migrations-pending")).toBe(true);
    expect(
      tips.every((t) => t.severity === "action" || t.severity === "warn"),
    ).toBe(true);
  });

  it("sorts tips action → warn → info", () => {
    const sorted = sortNeonOptimizationTips([
      { id: "z", severity: "info", title: "i", detail: "d" },
      { id: "a", severity: "action", title: "a", detail: "d" },
      { id: "w", severity: "warn", title: "w", detail: "d" },
    ]);
    expect(sorted.map((t) => t.severity)).toEqual(["action", "warn", "info"]);
  });

  it("flags high average CU", () => {
    const tips = buildNeonOptimizationTips({
      config: baseConfig,
      app: {
        priceCacheAgeMinutes: 10,
        priceCacheStaleForHealth: false,
        lastPriceCronSkipped: null,
        marketActiveNow: false,
      },
      cuHours: 93,
      windowHours: 248,
      publicTransferGb: 4.7,
      billableBranchMonths: 0,
      instantRestoreGbMonths: 0,
      consumptionError: null,
    });
    expect(tips.some((t) => t.id === "compute-always-warm")).toBe(true);
    // Quiet info tips suppressed when action/warn present
    expect(tips.every((t) => t.severity !== "info")).toBe(true);
  });

  it("emits consumption-error when consumptionError is set", () => {
    const tips = buildNeonOptimizationTips({
      config: baseConfig,
      app: {
        priceCacheAgeMinutes: 5,
        priceCacheStaleForHealth: false,
        lastPriceCronSkipped: false,
        marketActiveNow: true,
      },
      cuHours: null,
      windowHours: null,
      publicTransferGb: null,
      billableBranchMonths: null,
      instantRestoreGbMonths: null,
      consumptionError: "Neon API 403: forbidden",
    });
    const tip = tips.find((t) => t.id === "consumption-error");
    expect(tip?.title).toBe("Consumption API unavailable");
    expect(tip?.detail).toBe("Neon API 403: forbidden");
  });

  it("appends a recreate-key hint for ByteString header errors", () => {
    const tips = buildNeonOptimizationTips({
      config: baseConfig,
      app: {
        priceCacheAgeMinutes: 5,
        priceCacheStaleForHealth: false,
        lastPriceCronSkipped: false,
        marketActiveNow: true,
      },
      cuHours: null,
      windowHours: null,
      publicTransferGb: null,
      billableBranchMonths: null,
      instantRestoreGbMonths: null,
      consumptionError:
        "Cannot convert argument to a ByteString because the character at index 229 has a value of 8594 which is greater than 255",
    });
    const tip = tips.find((t) => t.id === "consumption-error");
    expect(tip?.title).toBe("Consumption API unavailable");
    expect(tip?.detail).toMatch(/Likely non-ASCII characters in NEON_API_KEY/);
    expect(tip?.detail).toMatch(/re-paste as plain text/);
  });

  it("flags a never-slept primary from started_at", () => {
    const tips = buildNeonOptimizationTips({
      config: baseConfig,
      app: {
        priceCacheAgeMinutes: 10,
        priceCacheStaleForHealth: false,
        lastPriceCronSkipped: null,
        marketActiveNow: false,
      },
      inventory: {
        projectId: "quiet-meadow-12345678",
        name: "Westara",
        regionId: "aws-eu-central-1",
        historyRetentionSeconds: 21600,
        defaultMinCu: 0.25,
        defaultMaxCu: 1,
        defaultSuspendTimeoutSeconds: 0,
        includedBranches: 10,
        fetchError: null,
        branches: [
          {
            id: "br-prod",
            name: "production",
            default: true,
            protected: true,
            parentId: null,
            logicalSizeBytes: 1,
            currentState: "ready",
            computeTimeSeconds: 100,
            activeTimeSeconds: 100,
          },
        ],
        endpoints: [
          {
            id: "ep-prod",
            branchId: "br-prod",
            branchName: "production",
            type: "read_write",
            state: "active",
            minCu: 0.25,
            maxCu: 1,
            suspendTimeoutSeconds: 0,
            lastActiveAt: "2026-08-05T15:54:22Z",
            startedAt: "2026-08-05T15:54:22Z",
            suspendedAt: null,
          },
        ],
      },
      cuHours: 10,
      windowHours: 48,
      publicTransferGb: 1,
      billableBranchMonths: 0,
      instantRestoreGbMonths: 0,
      consumptionError: null,
      nowMs: Date.parse("2026-09-14T08:00:00Z"),
    });
    expect(tips.some((t) => t.id === "compute-never-slept")).toBe(true);
  });

  it("links scale-to-zero to the branch compute page", () => {
    const tips = buildNeonOptimizationTips({
      config: baseConfig,
      app: {
        priceCacheAgeMinutes: 10,
        priceCacheStaleForHealth: false,
        lastPriceCronSkipped: null,
        marketActiveNow: true,
      },
      inventory: {
        projectId: "quiet-meadow-12345678",
        name: "Westara",
        regionId: "aws-eu-central-1",
        historyRetentionSeconds: 21600,
        defaultMinCu: 0.25,
        defaultMaxCu: 1,
        defaultSuspendTimeoutSeconds: -1,
        includedBranches: 10,
        fetchError: null,
        branches: [],
        endpoints: [
          {
            id: "ep-prod",
            branchId: "br-prod",
            branchName: "production",
            type: "read_write",
            state: "active",
            minCu: 0.25,
            maxCu: 1,
            suspendTimeoutSeconds: -1,
            lastActiveAt: null,
            startedAt: null,
            suspendedAt: null,
          },
        ],
      },
      cuHours: 1,
      windowHours: 24,
      publicTransferGb: 0,
      billableBranchMonths: 0,
      instantRestoreGbMonths: 0,
      consumptionError: null,
    });
    const tip = tips.find((t) => t.id === "scale-to-zero-disabled");
    expect(tip?.href).toBe(
      "https://console.neon.tech/app/projects/quiet-meadow-12345678/branches/br-prod/computes/ep-prod",
    );
    expect(tip?.href).not.toContain("/endpoints/");
  });

  it("flags billable branches", () => {
    const tips = buildNeonOptimizationTips({
      config: baseConfig,
      app: {
        priceCacheAgeMinutes: null,
        priceCacheStaleForHealth: false,
        lastPriceCronSkipped: null,
        marketActiveNow: true,
      },
      cuHours: 1,
      windowHours: 48,
      publicTransferGb: 1,
      billableBranchMonths: 0.5,
      instantRestoreGbMonths: 0,
      consumptionError: null,
    });
    expect(tips.some((t) => t.id === "extra-branches")).toBe(true);
  });
});

describe("neon-ops-shared status", () => {
  const summary =
    "Connected · migrations ok · schema ok · env ok · role captain_app · cache 18m";

  it("runtime status is stack-tile only (errors)", () => {
    const s = resolveNeonOpsStatus({
      databaseStatus: "error",
      databaseSummary: "Unreachable · …",
    });
    expect(s.status).toBe("error");
    expect(s.detail).toMatch(/Unreachable/);
  });

  it("runtime stays ok even when cost API missing (usage warns separately)", () => {
    const runtime = resolveNeonOpsStatus({
      databaseStatus: "ok",
      databaseSummary: summary,
    });
    expect(runtime.status).toBe("ok");
    expect(runtime.detail).toBe(summary);

    const usage = resolveNeonOpsUsagePosture({
      config: { ...baseConfig, consumptionReady: false },
      consumptionError: null,
      avgCu: null,
      priceCacheStaleForHealth: false,
      priceCacheAgeMinutes: 18,
    });
    expect(usage.status).toBe("warn");
    expect(usage.detail).toMatch(/NEON_API_KEY/);
    expect(shouldShowNeonUsageStrip(usage)).toBe(true);
    expect(
      shouldShowNeonUsageStrip(
        resolveNeonOpsUsagePosture({
          config: baseConfig,
          consumptionError: null,
          avgCu: 0.05,
          priceCacheStaleForHealth: false,
          priceCacheAgeMinutes: 10,
        }),
      ),
    ).toBe(true);
    expect(shouldShowNeonUsageStrip({ status: "ok", detail: "" })).toBe(false);
  });

  it("warm CU does not recolor runtime green", () => {
    const runtime = resolveNeonOpsStatus({
      databaseStatus: "ok",
      databaseSummary: summary,
    });
    expect(runtime.status).toBe("ok");
    expect(runtime.detail).toBe(summary);

    const usage = resolveNeonOpsUsagePosture({
      config: baseConfig,
      consumptionError: null,
      avgCu: 0.38,
      priceCacheStaleForHealth: false,
      priceCacheAgeMinutes: 18,
    });
    expect(usage.status).toBe("warn");
    expect(usage.detail).toMatch(/0\.38/);
  });
});

describe("window helpers", () => {
  it("computes window hours and avg CU", () => {
    expect(
      neonWindowHours("2026-08-01T00:00:00Z", "2026-08-02T00:00:00Z"),
    ).toBe(24);
    expect(avgCuFromHours(24, 24)).toBe(1);
  });
});

describe("decision helpers", () => {
  it("mixes cost lines", () => {
    const mix = mixUsdFromProjectLines([
      {
        costBreakdownUsd: {
          compute: 10,
          rootStorage: 1,
          childStorage: 0.5,
          instantRestore: 0.2,
          snapshots: 0,
          publicTransfer: 0,
          privateTransfer: 0,
          extraBranches: 1.5,
          total: 13.2,
        },
      },
    ]);
    expect(mix.compute).toBe(10);
    expect(mix.storage).toBe(1.5);
    expect(mix.pitr).toBe(0.2);
    expect(mix.extraBranches).toBe(1.5);
    expect(mix.total).toBe(13.2);
  });

  it("picks the first action tip", () => {
    expect(
      pickNeonNextAction([
        { id: "i", severity: "info", title: "i", detail: "d" },
        { id: "a", severity: "action", title: "Do this", detail: "d" },
      ])?.title,
    ).toBe("Do this");
  });

  it("points Console at the project and branch compute", () => {
    const links = buildNeonDeepLinks({
      projectId: "quiet-meadow-12345678",
      branchId: "br-prod",
      endpointId: "ep-misty-silence-asv3urzz",
    });
    expect(links.neonConsole).toContain("quiet-meadow-12345678");
    expect(links.endpoint).toBe(
      neonComputeConsoleUrl(
        "quiet-meadow-12345678",
        "br-prod",
        "ep-misty-silence-asv3urzz",
      ),
    );
    expect(links.endpoint).toContain(
      "/branches/br-prod/computes/ep-misty-silence-asv3urzz",
    );
    expect(links.endpoint).not.toContain("/endpoints/");
  });

  it("omits the compute link when branchId is missing", () => {
    const links = buildNeonDeepLinks({
      projectId: "quiet-meadow-12345678",
      endpointId: "ep-misty-silence-asv3urzz",
    });
    expect(links.endpoint).toBeNull();
  });

  it("marks Refresh cost as not pinging the health probe", () => {
    expect(defaultNeonWakeMap().refreshPingsDatabase).toBe(false);
  });
});

function stubPosture(
  over: Partial<Omit<NeonOpsPostureReport, "app">> & {
    app?: Partial<NeonOpsPostureReport["app"]>;
  } = {},
): NeonOpsPostureReport {
  const { app, ...rest } = over;
  return {
    generatedAt: "2026-09-14T12:00:00.000Z",
    status: "ok",
    detail: "Runtime not probed this load",
    health: null,
    runtimeProbed: false,
    usage: { status: "ok", detail: "" },
    config: baseConfig,
    inventory: null,
    cost: null,
    wake: defaultNeonWakeMap(),
    tips: [],
    deepLinks: buildNeonDeepLinks(),
    notes: [],
    ...rest,
    app: {
      priceCacheAgeMinutes: null,
      priceCacheStaleForHealth: false,
      lastPriceCronAt: null,
      lastPriceCronSkipped: null,
      lastPriceCronOk: null,
      lastPriceCronDetail: null,
      marketWindow: {
        timeZone: "Europe/Berlin",
        hourStart: 7,
        hourEnd: 22,
        offHoursMaxAgeMinutes: 25,
        healthStaleMinutes: 30,
      },
      marketActiveNow: true,
      ...app,
    },
  };
}

describe("mergeNeonPostureKeepingRuntime", () => {
  it("keeps health-derived tips after a runtime=0 refresh", () => {
    const previous = stubPosture({
      runtimeProbed: true,
      status: "error",
      detail: "Unreachable",
      health: {
        status: "error",
        summary: "Unreachable",
        db: "error",
        migrationsOk: true,
        schemaOk: true,
        envOk: true,
        databaseRole: "captain_app",
        priceCacheAgeMinutes: 8,
        priceCacheStale: false,
      },
      app: {
        priceCacheAgeMinutes: 8,
        priceCacheStaleForHealth: false,
        lastPriceCronSkipped: false,
        marketActiveNow: true,
      },
      tips: [
        {
          id: "db-unreachable",
          severity: "action",
          title: "Database unreachable",
          detail: "Ping failed",
        },
      ],
    });
    const next = stubPosture({
      runtimeProbed: false,
      health: null,
      tips: [],
      cost: {
        from: "2026-08-15T00:00:00.000Z",
        to: "2026-09-14T12:00:00.000Z",
        mtdFrom: "2026-09-01T00:00:00.000Z",
        granularity: "daily",
        plan: "launch",
        projects: [],
        totals: {
          cuHours: 10,
          estimatedCostUsd: 1,
          publicTransferGb: 1,
          billablePublicTransferGb: 0,
        },
        mixUsd: {
          compute: 1,
          storage: 0,
          pitr: 0,
          extraBranches: 0,
          transfer: 0,
          total: 1,
        },
        daily: [],
        projectedMonthUsd: 2,
        fetchError: null,
      },
    });
    const merged = mergeNeonPostureKeepingRuntime(previous, next);
    expect(merged.health?.db).toBe("error");
    expect(merged.runtimeProbed).toBe(true);
    expect(merged.tips.some((t) => t.id === "db-unreachable")).toBe(true);
    expect(merged.cost?.totals.cuHours).toBe(10);
  });
});
