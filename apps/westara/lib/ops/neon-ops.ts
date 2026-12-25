import "server-only";

import { DomainError } from "@/lib/api/domain-error-shared";
import { isPriceRefreshMarketActive } from "@/lib/captain/pricing/price-refresh-schedule-shared";
import { getLatestCronRun } from "@/lib/cron/cron-run-audit";
import {
  cronRunSucceeded,
  formatCronRunDetail,
} from "@/lib/cron/cron-run-audit-shared";
import { loadDatabaseHealthSlice } from "@/lib/ops/database-health";
import {
  neonBearerAuthorization,
  requireNeonApiKey,
  sanitizeNeonLatin1,
} from "@/lib/ops/neon-api-key-shared";
import {
  bucketsOverlappingRange,
  buildCostSnapshotReport,
  consumptionLookbackWindow,
  dailyCuHoursFromBuckets,
  defaultBillingWindow,
  NEON_CONSUMPTION_METRICS,
  type NeonConsumptionMetric,
  type NeonMetricBucket,
  type NeonPlanId,
  type NeonProjectConsumption,
  normalizeNeonPlanId,
  projectNeonMonthUsd,
} from "@/lib/ops/neon-cost-snapshot-shared";
import {
  findNeonComputePatchEndpoint,
  isAllowedNeonOpsCu,
  parseNeonInventory,
  primaryReadWriteEndpoint,
} from "@/lib/ops/neon-inventory-shared";
import {
  avgCuFromHours,
  buildNeonDeepLinks,
  buildNeonOptimizationTips,
  defaultMarketWindowSignals,
  defaultNeonWakeMap,
  mixUsdFromProjectLines,
  type NeonOpsDatabaseHealth,
  type NeonOpsPostureReport,
  neonWindowHours,
  resolveNeonOpsStatus,
  resolveNeonOpsUsagePosture,
  unprobedRuntimeStatus,
} from "@/lib/ops/neon-ops-shared";
import {
  databaseTileStatus,
  formatDatabaseTileDetail,
} from "@/lib/ops/ops-cockpit-shared";

const NEON_API = "https://console.neon.tech/api/v2";

function envConfigured(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

async function neonGet(
  apiKey: string,
  pathWithQuery: string,
): Promise<unknown> {
  const res = await fetch(`${NEON_API}${pathWithQuery}`, {
    headers: {
      Accept: "application/json",
      Authorization: neonBearerAuthorization(apiKey),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  const text = await res.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) {
    const msg =
      typeof body === "object" &&
      body &&
      "message" in body &&
      typeof (body as { message: unknown }).message === "string"
        ? (body as { message: string }).message
        : text.slice(0, 200);
    throw new Error(`Neon API ${res.status}: ${msg}`);
  }
  return body;
}

async function neonPatch(
  apiKey: string,
  path: string,
  body: unknown,
): Promise<unknown> {
  const res = await fetch(`${NEON_API}${path}`, {
    method: "PATCH",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: neonBearerAuthorization(apiKey),
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  if (!res.ok) {
    const msg =
      typeof parsed === "object" &&
      parsed &&
      "message" in parsed &&
      typeof (parsed as { message: unknown }).message === "string"
        ? (parsed as { message: string }).message
        : text.slice(0, 200);
    throw new Error(`Neon API ${res.status}: ${msg}`);
  }
  return parsed;
}

function firstProjectIdFromList(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const projects = (body as { projects?: unknown[] }).projects;
  if (!Array.isArray(projects) || projects.length === 0) return null;
  const first = projects[0];
  if (!first || typeof first !== "object") return null;
  const id = (first as { id?: unknown }).id;
  return typeof id === "string" && id.trim() ? id.trim() : null;
}

async function resolveNeonProjectId(input: {
  apiKey: string;
  orgId: string;
  envProjectId: string | null;
}): Promise<string | null> {
  if (input.envProjectId) return input.envProjectId;
  const params = new URLSearchParams({ limit: "20" });
  if (input.orgId) params.set("org_id", input.orgId);
  const body = await neonGet(input.apiKey, `/projects?${params.toString()}`);
  return firstProjectIdFromList(body);
}

async function fetchNeonInventory(input: {
  apiKey: string;
  projectId: string;
  plan: NeonPlanId;
}): Promise<NeonOpsPostureReport["inventory"]> {
  try {
    const [projectBody, endpointsBody, branchesBody] = await Promise.all([
      neonGet(input.apiKey, `/projects/${input.projectId}`),
      neonGet(input.apiKey, `/projects/${input.projectId}/endpoints`),
      neonGet(input.apiKey, `/projects/${input.projectId}/branches`),
    ]);
    return parseNeonInventory({
      projectId: input.projectId,
      plan: input.plan,
      projectBody,
      endpointsBody,
      branchesBody,
    });
  } catch (err) {
    return parseNeonInventory({
      projectId: input.projectId,
      plan: input.plan,
      projectBody: {},
      endpointsBody: {},
      branchesBody: {},
      fetchError: err instanceof Error ? err.message : "Inventory fetch failed",
    });
  }
}

export async function updateNeonEndpointCompute(input: {
  endpointId: string;
  minCu: number;
  maxCu: number;
  suspendTimeoutSeconds: number;
}): Promise<{ endpointId: string; minCu: number; maxCu: number }> {
  const apiKey = requireNeonApiKey(process.env.NEON_API_KEY);
  const orgId = sanitizeNeonLatin1(process.env.NEON_ORG_ID) ?? "";
  const envProjectId = sanitizeNeonLatin1(process.env.NEON_PROJECT_ID) || null;
  const projectId = await resolveNeonProjectId({
    apiKey,
    orgId,
    envProjectId,
  });
  if (!projectId) {
    throw new DomainError("NEON_PROJECT_MISSING", {
      message: "NEON_PROJECT_ID is not set and no project was found",
      httpStatus: 400,
    });
  }
  if (input.maxCu < input.minCu) {
    throw new DomainError("INVALID_NEON_COMPUTE", {
      message: "Max CU must be ≥ min CU",
      httpStatus: 400,
    });
  }
  const planDefault = normalizeNeonPlanId(process.env.NEON_PLAN);
  const inventory = await fetchNeonInventory({
    apiKey,
    projectId,
    plan: planDefault,
  });
  if (!inventory || inventory.endpoints.length === 0) {
    throw new DomainError("NEON_INVENTORY_UNAVAILABLE", {
      message: inventory?.fetchError ?? "Could not load Neon endpoints",
      httpStatus: 400,
    });
  }
  const endpoint = findNeonComputePatchEndpoint(inventory, input.endpointId);
  if (!endpoint) {
    throw new DomainError("UNKNOWN_NEON_ENDPOINT", {
      message: "Endpoint is not the primary read-write compute",
      httpStatus: 400,
    });
  }
  if (
    !isAllowedNeonOpsCu(input.minCu, endpoint.minCu, endpoint.maxCu) ||
    !isAllowedNeonOpsCu(input.maxCu, endpoint.minCu, endpoint.maxCu)
  ) {
    throw new DomainError("INVALID_NEON_COMPUTE", {
      message: "CU must be a Neon autoscaling step (0.25, 0.5, or 1–16)",
      httpStatus: 400,
    });
  }
  await neonPatch(
    apiKey,
    `/projects/${projectId}/endpoints/${input.endpointId}`,
    {
      endpoint: {
        autoscaling_limit_min_cu: input.minCu,
        autoscaling_limit_max_cu: input.maxCu,
        suspend_timeout_seconds: input.suspendTimeoutSeconds,
      },
    },
  );
  return {
    endpointId: input.endpointId,
    minCu: input.minCu,
    maxCu: input.maxCu,
  };
}

function parseConsumptionProjects(
  body: unknown,
  fallbackFrom: string,
  fallbackTo: string,
): NeonProjectConsumption[] {
  if (!body || typeof body !== "object") return [];
  const projects = (body as { projects?: unknown[] }).projects;
  if (!Array.isArray(projects)) return [];

  const out: NeonProjectConsumption[] = [];
  for (const raw of projects) {
    if (!raw || typeof raw !== "object") continue;
    const p = raw as {
      project_id?: string;
      periods?: Array<{
        period_plan?: string;
        consumption?: Array<{
          timeframe_start?: string;
          timeframe_end?: string;
          metrics?: Array<{ metric_name?: string; value?: number }>;
        }>;
      }>;
    };
    const projectId = p.project_id?.trim();
    if (!projectId) continue;
    let periodPlan: string | null = null;
    const buckets: NeonMetricBucket[] = [];
    for (const period of p.periods ?? []) {
      if (period.period_plan) periodPlan = period.period_plan;
      for (const c of period.consumption ?? []) {
        const metrics: NeonMetricBucket["metrics"] = {};
        for (const m of c.metrics ?? []) {
          const name = m.metric_name as NeonConsumptionMetric | undefined;
          if (
            !name ||
            !(NEON_CONSUMPTION_METRICS as readonly string[]).includes(name)
          ) {
            continue;
          }
          // Neon may encode counters as numbers or numeric strings.
          const raw = m.value as unknown;
          const n =
            typeof raw === "number"
              ? raw
              : typeof raw === "string"
                ? Number(raw)
                : NaN;
          if (Number.isFinite(n)) {
            metrics[name] = n;
          }
        }
        buckets.push({
          timeframeStart: c.timeframe_start ?? fallbackFrom,
          timeframeEnd: c.timeframe_end ?? fallbackTo,
          metrics,
        });
      }
    }
    out.push({ projectId, periodPlan, buckets });
  }
  return out;
}

async function fetchConsumptionProjects(input: {
  apiKey: string;
  orgId: string;
  projectId: string | null;
  from: string;
  to: string;
}): Promise<NeonProjectConsumption[]> {
  const metrics = NEON_CONSUMPTION_METRICS.join(",");
  const params = new URLSearchParams({
    org_id: input.orgId,
    from: input.from,
    to: input.to,
    granularity: "daily",
    metrics,
    limit: "100",
  });
  if (input.projectId) {
    params.append("project_ids", input.projectId);
  }
  const body = await neonGet(
    input.apiKey,
    `/consumption_history/v2/projects?${params.toString()}`,
  );
  return parseConsumptionProjects(body, input.from, input.to);
}

function toNeonOpsDatabaseHealth(
  slice: Awaited<ReturnType<typeof loadDatabaseHealthSlice>>,
): NeonOpsDatabaseHealth {
  const tile = {
    db: slice.db,
    migrationsOk: slice.migrationsOk,
    schemaOk: slice.schemaOk,
    envOk: slice.envOk,
    databaseRole: slice.databaseRole,
    priceCacheAgeMinutes: slice.priceCacheAgeMinutes,
    priceCacheStale: slice.priceCacheStale,
  };
  return {
    status: databaseTileStatus(tile),
    summary: formatDatabaseTileDetail(tile),
    ...tile,
  };
}

async function loadPriceCronSignals(): Promise<{
  lastPriceCronAt: string | null;
  lastPriceCronSkipped: boolean | null;
  lastPriceCronOk: boolean | null;
  lastPriceCronDetail: string | null;
}> {
  let lastPriceCronAt: string | null = null;
  let lastPriceCronSkipped: boolean | null = null;
  let lastPriceCronOk: boolean | null = null;
  let lastPriceCronDetail: string | null = null;
  try {
    const last = await getLatestCronRun("cron.price_refresh");
    if (last) {
      lastPriceCronAt = last.createdAt.toISOString();
      lastPriceCronOk = cronRunSucceeded(last.metadata);
      lastPriceCronDetail = formatCronRunDetail(last.metadata);
      if (last.metadata && typeof last.metadata === "object") {
        lastPriceCronSkipped =
          (last.metadata as { skipped?: boolean }).skipped === true;
      }
    }
  } catch {
    // audit unavailable
  }

  return {
    lastPriceCronAt,
    lastPriceCronSkipped,
    lastPriceCronOk,
    lastPriceCronDetail,
  };
}

export async function buildOpsNeonPostureReport(options?: {
  includeRuntime?: boolean;
}): Promise<NeonOpsPostureReport> {
  const includeRuntime = options?.includeRuntime !== false;
  const orgId = sanitizeNeonLatin1(process.env.NEON_ORG_ID);
  const envProjectId = sanitizeNeonLatin1(process.env.NEON_PROJECT_ID) || null;
  const planEnv = process.env.NEON_PLAN?.trim();
  const planDefault: NeonPlanId = normalizeNeonPlanId(planEnv ?? "launch");

  const config = {
    apiKeyConfigured: envConfigured("NEON_API_KEY"),
    orgIdConfigured: envConfigured("NEON_ORG_ID"),
    projectIdConfigured:
      Boolean(envProjectId) || envConfigured("NEON_PROJECT_ID"),
    consumptionReady:
      envConfigured("NEON_API_KEY") && envConfigured("NEON_ORG_ID"),
  };

  const now = new Date();
  const mtd = defaultBillingWindow(now);
  const lookback = consumptionLookbackWindow(now, 30);
  const marketActiveNow = isPriceRefreshMarketActive(now);

  const runtimePromise = includeRuntime
    ? Promise.all([loadDatabaseHealthSlice(), loadPriceCronSignals()])
    : Promise.resolve(null);

  let cost: NeonOpsPostureReport["cost"] = null;
  let consumptionError: string | null = null;
  let inventory: NeonOpsPostureReport["inventory"] = null;
  let projectsForTips: ReturnType<typeof buildCostSnapshotReport>["projects"] =
    [];

  if (config.consumptionReady) {
    try {
      const apiKey = requireNeonApiKey(process.env.NEON_API_KEY);
      if (!orgId) {
        throw new Error(
          "NEON_ORG_ID is missing or contains only non-ASCII characters. Re-paste from Neon Console → Organization settings as plain text.",
        );
      }
      const projectId =
        envProjectId ??
        (await resolveNeonProjectId({
          apiKey,
          orgId,
          envProjectId,
        }));
      const [projects, inv] = await Promise.all([
        fetchConsumptionProjects({
          apiKey,
          orgId,
          projectId,
          from: lookback.from,
          to: lookback.to,
        }),
        projectId
          ? fetchNeonInventory({
              apiKey,
              projectId,
              plan: planDefault,
            })
          : Promise.resolve(null),
      ]);
      inventory = inv;
      const mtdProjects = projects.map((p) => ({
        ...p,
        buckets: bucketsOverlappingRange(p.buckets, mtd.from, mtd.to),
      }));
      const report = buildCostSnapshotReport({
        from: mtd.from,
        to: mtd.to,
        granularity: "daily",
        source: "consumption_v2",
        planDefault,
        projects: mtdProjects,
        planOverride: planEnv ? planDefault : undefined,
      });
      projectsForTips = report.projects;
      const mapped = report.projects.map((p) => ({
        projectId: p.projectId,
        plan: p.plan,
        cuHours: p.units.cuHours,
        estimatedCostUsd: p.costUsd.total,
        publicTransferGb: p.units.publicTransferGb,
        billablePublicTransferGb: p.units.billablePublicTransferGb,
        billableBranchMonths: p.units.billableBranchMonths,
        rootGbMonths: p.units.rootGbMonths,
        childGbMonths: p.units.childGbMonths,
        instantRestoreGbMonths: p.units.instantRestoreGbMonths,
        costBreakdownUsd: p.costUsd,
      }));
      const windowHours = neonWindowHours(mtd.from, mtd.to);
      cost = {
        from: lookback.from,
        to: lookback.to,
        mtdFrom: mtd.from,
        granularity: "daily",
        plan: planDefault,
        projects: mapped,
        totals: {
          cuHours: report.totals.cuHours,
          estimatedCostUsd: report.totals.costUsd,
          publicTransferGb: report.totals.publicTransferGb,
          billablePublicTransferGb: report.totals.billablePublicTransferGb,
        },
        mixUsd: mixUsdFromProjectLines(mapped),
        daily: dailyCuHoursFromBuckets(projects.flatMap((p) => p.buckets)),
        projectedMonthUsd: projectNeonMonthUsd(
          report.totals.costUsd,
          windowHours,
        ),
        fetchError: null,
      };
    } catch (err) {
      consumptionError =
        err instanceof Error ? err.message : "Consumption fetch failed";
      cost = {
        from: lookback.from,
        to: lookback.to,
        mtdFrom: mtd.from,
        granularity: "daily",
        plan: planDefault,
        projects: [],
        totals: {
          cuHours: 0,
          estimatedCostUsd: 0,
          publicTransferGb: 0,
          billablePublicTransferGb: 0,
        },
        mixUsd: mixUsdFromProjectLines([]),
        daily: [],
        projectedMonthUsd: 0,
        fetchError: consumptionError,
      };
    }
  } else if (config.apiKeyConfigured) {
    try {
      const apiKey = requireNeonApiKey(process.env.NEON_API_KEY);
      const projectId = await resolveNeonProjectId({
        apiKey,
        orgId: orgId ?? "",
        envProjectId,
      });
      if (projectId) {
        inventory = await fetchNeonInventory({
          apiKey,
          projectId,
          plan: planDefault,
        });
      }
    } catch {
      /* inventory optional without org */
    }
  }

  const runtimePair = await runtimePromise;
  const health = runtimePair ? toNeonOpsDatabaseHealth(runtimePair[0]) : null;
  const cronSignals = runtimePair
    ? runtimePair[1]
    : {
        lastPriceCronAt: null,
        lastPriceCronSkipped: null,
        lastPriceCronOk: null,
        lastPriceCronDetail: null,
      };

  const priceCacheStaleForHealth = health?.priceCacheStale ?? false;
  const app = {
    priceCacheAgeMinutes: health?.priceCacheAgeMinutes ?? null,
    priceCacheStaleForHealth,
    ...cronSignals,
    marketWindow: defaultMarketWindowSignals(),
    marketActiveNow,
  };

  const windowHours = neonWindowHours(mtd.from, mtd.to);
  const cuHours = cost?.totals.cuHours ?? null;
  const avgCu = cuHours != null ? avgCuFromHours(cuHours, windowHours) : null;
  const primaryCost = projectsForTips[0];
  const tips = buildNeonOptimizationTips({
    config,
    app: {
      priceCacheAgeMinutes: app.priceCacheAgeMinutes,
      priceCacheStaleForHealth: app.priceCacheStaleForHealth,
      lastPriceCronSkipped: app.lastPriceCronSkipped,
      marketActiveNow: app.marketActiveNow,
    },
    health: health
      ? {
          status: health.status,
          db: health.db,
          migrationsOk: health.migrationsOk,
          schemaOk: health.schemaOk,
          envOk: health.envOk,
          databaseRole: health.databaseRole,
          priceCacheStale: health.priceCacheStale,
        }
      : null,
    inventory,
    cuHours,
    windowHours,
    publicTransferGb: cost?.totals.publicTransferGb ?? null,
    billableBranchMonths: primaryCost?.units.billableBranchMonths ?? null,
    instantRestoreGbMonths: primaryCost?.units.instantRestoreGbMonths ?? null,
    consumptionError,
    nowMs: now.getTime(),
  });

  const runtime = health
    ? resolveNeonOpsStatus({
        databaseStatus: health.status,
        databaseSummary: health.summary,
      })
    : unprobedRuntimeStatus();
  const usage = resolveNeonOpsUsagePosture({
    config,
    consumptionError,
    avgCu,
    priceCacheStaleForHealth,
    priceCacheAgeMinutes: health?.priceCacheAgeMinutes ?? null,
  });

  const primaryEp = primaryReadWriteEndpoint(inventory);
  const projectIdForLinks =
    inventory?.projectId ??
    envProjectId ??
    cost?.projects[0]?.projectId ??
    null;

  return {
    generatedAt: now.toISOString(),
    status: runtime.status,
    detail: runtime.detail,
    health,
    runtimeProbed: includeRuntime,
    usage,
    config,
    app,
    inventory,
    cost,
    wake: defaultNeonWakeMap(),
    tips,
    deepLinks: buildNeonDeepLinks({
      projectId: projectIdForLinks,
      branchId: primaryEp?.branchId ?? null,
      endpointId: primaryEp?.id ?? null,
    }),
    notes: [],
  };
}
