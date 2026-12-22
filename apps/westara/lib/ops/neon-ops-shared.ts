/**
 * Client-safe Neon Ops posture — cost signals, app wiring, optimization tips.
 * No API keys or connection strings in the report.
 */

import {
  PRICE_CACHE_HEALTH_STALE_MINUTES,
  PRICE_REFRESH_MARKET_HOUR_END,
  PRICE_REFRESH_MARKET_HOUR_START,
  PRICE_REFRESH_MARKET_TIME_ZONE,
  PRICE_REFRESH_OFF_HOURS_MAX_AGE_MS,
} from "@/lib/captain/pricing/price-refresh-schedule-shared";
import { neonConsumptionErrorTipDetail } from "@/lib/ops/neon-api-key-shared";
import {
  cuSecondsToCuHours,
  NEON_PUBLIC_TRANSFER_ALLOWANCE_GB,
  type NeonDailyCuPoint,
  type NeonPlanId,
  type NeonProjectCostLines,
} from "@/lib/ops/neon-cost-snapshot-shared";
import type { NeonOpsInventory } from "@/lib/ops/neon-inventory-shared";
import {
  hoursSinceIso,
  isNeonScaleToZeroEnabled,
  primaryReadWriteEndpoint,
} from "@/lib/ops/neon-inventory-shared";
import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";
import { WESTARA_PRODUCTION_HEALTH_URL } from "@/lib/ops/uptime-robot-shared";

export type NeonOpsConfigFlags = {
  apiKeyConfigured: boolean;
  orgIdConfigured: boolean;
  projectIdConfigured: boolean;
  /** True when consumption history can be queried (key + org). */
  consumptionReady: boolean;
};

/**
 * Same fields as Cockpit Database stack tile (platform health slice).
 * Shared summary line keeps tile + page aligned.
 */
export type NeonOpsDatabaseHealth = {
  /** Combined tile status (db + migrations/schema/env). */
  status: OpsHealthStatus;
  /** Same string as Cockpit stack tile detail. */
  summary: string;
  db: OpsHealthStatus;
  migrationsOk: boolean;
  schemaOk: boolean;
  envOk: boolean;
  databaseRole: string | null;
  priceCacheAgeMinutes: number | null;
  priceCacheStale: boolean;
};

export type NeonOpsAppSignals = {
  /** Newest price_cache.fetched_at age in minutes (null if empty). */
  priceCacheAgeMinutes: number | null;
  priceCacheStaleForHealth: boolean;
  /** Last cron.price_refresh audit row. */
  lastPriceCronAt: string | null;
  lastPriceCronSkipped: boolean | null;
  lastPriceCronOk: boolean | null;
  lastPriceCronDetail: string | null;
  /** Market window policy (Europe/Berlin). */
  marketWindow: {
    timeZone: string;
    hourStart: number;
    hourEnd: number;
    offHoursMaxAgeMinutes: number;
    healthStaleMinutes: number;
  };
  marketActiveNow: boolean;
};

export type NeonOpsOptimizationTip = {
  id: string;
  severity: "info" | "warn" | "action";
  title: string;
  detail: string;
  href?: string;
  cta?: string;
};

export type NeonOpsCostMixUsd = {
  compute: number;
  storage: number;
  pitr: number;
  extraBranches: number;
  transfer: number;
  total: number;
};

export type NeonOpsWakeMap = {
  uptimeRobotUrl: string;
  uptimeRobotIsLive: boolean;
  refreshPingsDatabase: boolean;
};

/**
 * Usage / cost posture — separate from runtime health so Cockpit tile and
 * page hero stay aligned (green DB ≠ amber “set API key” / warm CU).
 */
export type NeonOpsUsagePosture = {
  status: OpsHealthStatus;
  detail: string;
};

export type NeonOpsPostureReport = {
  generatedAt: string;
  /**
   * **Runtime** status only — same as Cockpit Database stack tile
   * (`databaseTileStatus` + `formatDatabaseTileDetail`).
   */
  status: OpsHealthStatus;
  /** Exact stack-tile one-liner (Connected · migrations ok · …). */
  detail: string;
  /**
   * Runtime DB ping — null when this load skipped the probe (`?runtime=0`).
   * Skips health/schema/cron/audit; staff-role auth still opens Postgres.
   */
  health: NeonOpsDatabaseHealth | null;
  runtimeProbed: boolean;
  /** Neon API / CU / transfer — never overwrites runtime status. */
  usage: NeonOpsUsagePosture;
  config: NeonOpsConfigFlags;
  app: NeonOpsAppSignals;
  /** Neon Management API inventory (computes, branches, PITR). */
  inventory: NeonOpsInventory | null;
  /** Null when consumption API not configured or failed. */
  cost: {
    from: string;
    to: string;
    mtdFrom: string;
    granularity: "daily";
    plan: NeonPlanId;
    projects: Array<{
      projectId: string;
      plan: NeonPlanId;
      cuHours: number;
      estimatedCostUsd: number;
      publicTransferGb: number;
      billablePublicTransferGb: number;
      billableBranchMonths: number;
      rootGbMonths: number;
      childGbMonths: number;
      instantRestoreGbMonths: number;
      costBreakdownUsd: NeonProjectCostLines["costUsd"];
    }>;
    totals: {
      cuHours: number;
      estimatedCostUsd: number;
      publicTransferGb: number;
      billablePublicTransferGb: number;
    };
    mixUsd: NeonOpsCostMixUsd;
    daily: NeonDailyCuPoint[];
    projectedMonthUsd: number;
    fetchError: string | null;
  } | null;
  wake: NeonOpsWakeMap;
  tips: NeonOpsOptimizationTip[];
  deepLinks: {
    neonConsole: string;
    billing: string;
    docsCost: string;
    docsTransfer: string;
    endpoint: string | null;
  };
  notes: string[];
};

/** Neon console page for one compute on a branch. */
export function neonComputeConsoleUrl(
  projectId: string,
  branchId: string,
  endpointId: string,
): string {
  return `https://console.neon.tech/app/projects/${projectId}/branches/${branchId}/computes/${endpointId}`;
}

export function buildNeonDeepLinks(input?: {
  projectId?: string | null;
  branchId?: string | null;
  endpointId?: string | null;
}): NeonOpsPostureReport["deepLinks"] {
  const projectId = input?.projectId?.trim() || null;
  const branchId = input?.branchId?.trim() || null;
  const endpointId = input?.endpointId?.trim() || null;
  return {
    neonConsole: projectId
      ? `https://console.neon.tech/app/projects/${projectId}`
      : "https://console.neon.tech",
    billing: "https://console.neon.tech/app/billing",
    docsCost: "https://neon.com/docs/introduction/cost-optimization",
    docsTransfer: "https://neon.com/docs/introduction/network-transfer",
    endpoint:
      projectId && branchId && endpointId
        ? neonComputeConsoleUrl(projectId, branchId, endpointId)
        : null,
  };
}

export function defaultMarketWindowSignals(): NeonOpsAppSignals["marketWindow"] {
  return {
    timeZone: PRICE_REFRESH_MARKET_TIME_ZONE,
    hourStart: PRICE_REFRESH_MARKET_HOUR_START,
    hourEnd: PRICE_REFRESH_MARKET_HOUR_END,
    offHoursMaxAgeMinutes: Math.round(
      PRICE_REFRESH_OFF_HOURS_MAX_AGE_MS / 60_000,
    ),
    healthStaleMinutes: PRICE_CACHE_HEALTH_STALE_MINUTES,
  };
}

const TIP_SEVERITY_RANK: Record<"action" | "warn" | "info", number> = {
  action: 0,
  warn: 1,
  info: 2,
};

/** action → warn → info (stable for equal severity). */
export function sortNeonOptimizationTips(
  tips: readonly NeonOpsOptimizationTip[],
): NeonOpsOptimizationTip[] {
  return [...tips].sort(
    (a, b) =>
      TIP_SEVERITY_RANK[a.severity] - TIP_SEVERITY_RANK[b.severity] ||
      a.id.localeCompare(b.id),
  );
}

/**
 * Pure tip builder from measured signals — unit-tested.
 */
export function buildNeonOptimizationTips(input: {
  config: NeonOpsConfigFlags;
  app: Pick<
    NeonOpsAppSignals,
    | "priceCacheAgeMinutes"
    | "priceCacheStaleForHealth"
    | "lastPriceCronSkipped"
    | "marketActiveNow"
  >;
  /** Runtime health (Cockpit Database tile). */
  health?: Pick<
    NeonOpsDatabaseHealth,
    | "status"
    | "db"
    | "migrationsOk"
    | "schemaOk"
    | "envOk"
    | "databaseRole"
    | "priceCacheStale"
  > | null;
  inventory?: NeonOpsInventory | null;
  /** CU-hours in the current cost window (partial month ok). */
  cuHours: number | null;
  /** Wall hours covered by cost window. */
  windowHours: number | null;
  publicTransferGb: number | null;
  billableBranchMonths: number | null;
  instantRestoreGbMonths: number | null;
  consumptionError: string | null;
  nowMs?: number;
}): NeonOpsOptimizationTip[] {
  const tips: NeonOpsOptimizationTip[] = [];

  const health = input.health;
  if (health) {
    if (health.db !== "ok") {
      tips.push({
        id: "db-unreachable",
        severity: "action",
        title: "Database unreachable",
        detail:
          "Ping failed for DATABASE_URL. Check Neon project status, pooler host, and captain_app credentials before cost tuning.",
      });
    }
    if (!health.migrationsOk) {
      tips.push({
        id: "migrations-pending",
        severity: "action",
        title: "Migrations pending",
        detail:
          "Drizzle journal lags schema. Run pnpm db:migrate with DATABASE_URL_UNPOOLED (or fix journal drift).",
      });
    }
    if (!health.schemaOk) {
      tips.push({
        id: "schema-drift",
        severity: "action",
        title: "Schema drift",
        detail:
          "Required tables/columns missing vs app expectations. Apply missing migrations or restore from a known-good branch.",
      });
    }
    if (!health.envOk) {
      tips.push({
        id: "env-issues",
        severity: "warn",
        title: "Production env incomplete",
        detail:
          "checkProductionEnv reported missing required vars. Fix before treating other DB warnings as noise.",
      });
    }
    if (
      health.databaseRole &&
      health.databaseRole.toLowerCase() === "neondb_owner"
    ) {
      tips.push({
        id: "owner-role",
        severity: "action",
        title: "Runtime role is neondb_owner",
        detail:
          "Point DATABASE_URL at captain_app on the pooler so FORCE RLS applies. Owner bypasses tenant policies.",
      });
    } else if (
      health.databaseRole &&
      health.databaseRole.toLowerCase() !== "captain_app"
    ) {
      tips.push({
        id: "unexpected-role",
        severity: "warn",
        title: `Runtime role is ${health.databaseRole}`,
        detail:
          "Production expects captain_app on the pooler. Confirm role grants and connection string.",
      });
    }
  }

  if (!input.config.apiKeyConfigured || !input.config.orgIdConfigured) {
    tips.push({
      id: "configure-neon-api",
      severity: "action",
      title: "Connect Neon API for live cost",
      detail:
        "Set NEON_API_KEY and NEON_ORG_ID (optional NEON_PROJECT_ID) on the product env to load CU-hours and transfer from Consumption API. Keys never appear in this UI.",
    });
  }

  if (input.consumptionError) {
    tips.push({
      id: "consumption-error",
      severity: "warn",
      title: "Consumption API unavailable",
      detail: neonConsumptionErrorTipDetail(input.consumptionError),
    });
  }

  const primary = primaryReadWriteEndpoint(input.inventory ?? null);
  const startedHours = hoursSinceIso(primary?.startedAt ?? null, input.nowMs);
  const recentlyRestarted =
    startedHours != null && startedHours < 24 && primary?.state === "active";

  if (primary && !isNeonScaleToZeroEnabled(primary.suspendTimeoutSeconds)) {
    tips.push({
      id: "scale-to-zero-disabled",
      severity: "action",
      title: "Scale to zero is off",
      detail:
        "Production compute is set to always on. Idle hours still accrue CU-hours. Enable 5-minute suspend on the endpoint.",
      href:
        input.inventory && primary.branchId
          ? neonComputeConsoleUrl(
              input.inventory.projectId,
              primary.branchId,
              primary.id,
            )
          : undefined,
      cta: "Open endpoint",
    });
  }

  if (primary && primary.maxCu > 2) {
    tips.push({
      id: "cu-max-high",
      severity: "warn",
      title: `CU max is ${primary.maxCu}`,
      detail: `Autoscaling can grow to ${primary.maxCu} CU on a spike. Cap at 1 (or 2) unless you have a measured need.`,
      cta: "Change cap",
    });
  }

  if (
    primary?.state === "active" &&
    startedHours != null &&
    startedHours >= 24
  ) {
    tips.push({
      id: "compute-never-slept",
      severity: "action",
      title: "Primary has not suspended",
      detail: `Compute has been active for ~${Math.round(startedHours)} hours (started_at). Check UptimeRobot hits /api/health/live and that crons leave a 5-minute idle gap.`,
      href: WESTARA_PRODUCTION_HEALTH_URL,
      cta: "Live probe",
    });
  }

  if (
    input.cuHours != null &&
    input.windowHours != null &&
    input.windowHours > 24
  ) {
    const avgCu = input.cuHours / input.windowHours;
    if (avgCu >= 0.2) {
      if (recentlyRestarted) {
        tips.push({
          id: "compute-mtd-includes-warm",
          severity: "info",
          title: "Month-to-date CU includes earlier hours",
          detail: `~${avgCu.toFixed(2)} average CU over the window (${input.cuHours.toFixed(0)} CU-h). Primary restarted in the last 24h — use the daily series, not MTD average, to see if nights are sleeping now.`,
        });
      } else if (startedHours == null || startedHours >= 24) {
        tips.push({
          id: "compute-always-warm",
          severity: "action",
          title: "Compute looks continuously warm",
          detail: `~${avgCu.toFixed(2)} average CU over the window (${input.cuHours.toFixed(0)} CU-h / ${Math.round(input.windowHours)} h). Confirm scale-to-zero (5 min idle), UptimeRobot on /api/health/live, and that skip-path crons do not keep a connection open.`,
        });
      }
    } else if (avgCu >= 0.05) {
      tips.push({
        id: "compute-moderate",
        severity: "info",
        title: "Moderate compute usage",
        detail: `~${avgCu.toFixed(2)} average CU. Keep an eye on price-refresh duration via pnpm ops:capacity if fleets grow.`,
      });
    }
  }

  const inv = input.inventory;
  if (inv && inv.branches.length > inv.includedBranches) {
    tips.push({
      id: "branch-over-allowance",
      severity: "action",
      title: `${inv.branches.length} branches (plan includes ${inv.includedBranches})`,
      detail:
        "Extra branches bill ~$1.50/branch-month after the plan allowance. Delete leftovers or set TTL.",
      href: `https://console.neon.tech/app/projects/${inv.projectId}`,
      cta: "Open project",
    });
  }

  if (
    input.publicTransferGb != null &&
    input.publicTransferGb > NEON_PUBLIC_TRANSFER_ALLOWANCE_GB * 0.5
  ) {
    tips.push({
      id: "transfer-half",
      severity: "warn",
      title: "Public transfer past half allowance",
      detail: `${input.publicTransferGb.toFixed(1)} GB used of ${NEON_PUBLIC_TRANSFER_ALLOWANCE_GB} GB free per project. Review large exports, unbounded SELECTs, and avoid routine pg_dump.`,
    });
  }

  if (input.billableBranchMonths != null && input.billableBranchMonths > 0.01) {
    tips.push({
      id: "extra-branches",
      severity: "action",
      title: "Billable extra branches",
      detail:
        "Child branches beyond plan allowance cost ~$1.50/branch-month. Delete DR/e2e/preview leftovers or set branch TTL.",
    });
  }

  if (
    input.instantRestoreGbMonths != null &&
    input.instantRestoreGbMonths > 0.5
  ) {
    tips.push({
      id: "pitr-storage",
      severity: "warn",
      title: "Instant restore history is material",
      detail:
        "PITR storage is billed on root branches. Shorten history window toward your RPO (e.g. 1 day if ≤24h is enough).",
    });
  }

  if (input.app.priceCacheStaleForHealth) {
    tips.push({
      id: "price-cache-stale",
      severity: "warn",
      title: "Price cache older than health threshold",
      detail: `Newest mark is ${input.app.priceCacheAgeMinutes ?? "?"}m old (health fails after ${PRICE_CACHE_HEALTH_STALE_MINUTES}m). Check cron.price_refresh and market data providers.`,
    });
  }

  if (input.app.lastPriceCronSkipped === true && input.app.marketActiveNow) {
    tips.push({
      id: "cron-skip-during-market",
      severity: "warn",
      title: "Last price cron skipped while market is active",
      detail:
        "Unexpected during market hours — check audit metadata or force a manual refresh.",
    });
  }

  // Drop noise info tips (transfer-ok, market-hours, CLI) when anything needs action.
  // Policy lives on the Price cron card; CLI is documented in ops.md.
  const sorted = sortNeonOptimizationTips(tips);
  const hasAttention = sorted.some(
    (t) => t.severity === "action" || t.severity === "warn",
  );
  if (hasAttention) {
    return sorted.filter((t) => t.severity !== "info");
  }
  // Quiet day: keep at most one calm info tip (prefer compute-moderate if present).
  const quietInfo =
    sorted.find((t) => t.id === "compute-moderate") ??
    sorted.find((t) => t.severity === "info");
  return quietInfo ? [quietInfo] : [];
}

function worseStatus(a: OpsHealthStatus, b: OpsHealthStatus): OpsHealthStatus {
  if (a === "error" || b === "error") return "error";
  if (a === "warn" || b === "warn") return "warn";
  return "ok";
}

/**
 * Runtime hero = Cockpit Database tile (only).
 * Cost/API/CU never change `status` / `detail` — they live on {@link resolveNeonOpsUsagePosture}.
 */
export function resolveNeonOpsStatus(input: {
  /** Platform DB health status (stack tile). */
  databaseStatus: OpsHealthStatus;
  databaseSummary: string;
}): { status: OpsHealthStatus; detail: string } {
  return {
    status: input.databaseStatus,
    detail: input.databaseSummary || "Database health unknown",
  };
}

/** Neon Consumption API + CU/transfer — secondary strip on Database page. */
export function resolveNeonOpsUsagePosture(input: {
  config: NeonOpsConfigFlags;
  consumptionError: string | null;
  avgCu: number | null;
  /** Price cache age (informational for usage, not runtime tile status). */
  priceCacheStaleForHealth: boolean;
  priceCacheAgeMinutes: number | null;
}): NeonOpsUsagePosture {
  let status: OpsHealthStatus = "ok";
  const parts: string[] = [];

  if (!input.config.consumptionReady) {
    status = worseStatus(status, "warn");
    parts.push("set NEON_API_KEY + NEON_ORG_ID for cost signals");
  }
  if (input.consumptionError) {
    status = worseStatus(status, "warn");
    parts.push("consumption API unavailable");
  }
  if (input.avgCu != null && input.avgCu >= 0.2) {
    status = worseStatus(status, "warn");
    parts.push(
      `compute ~${input.avgCu.toFixed(2)} CU avg (scale-to-zero / crons)`,
    );
  } else if (
    input.config.consumptionReady &&
    !input.consumptionError &&
    input.avgCu != null &&
    input.avgCu > 0
  ) {
    // Informational only when there is real compute (avoid ~0.00 noise).
    parts.push(`~${input.avgCu.toFixed(2)} CU avg this period`);
  }

  if (input.priceCacheStaleForHealth) {
    status = worseStatus(status, "warn");
    parts.push(
      `price cache ${input.priceCacheAgeMinutes ?? "?"}m (health threshold ${PRICE_CACHE_HEALTH_STALE_MINUTES}m)`,
    );
  }

  if (parts.length === 0) {
    // Quiet + ready: hide usage strip in UI (status ok, empty detail).
    if (input.config.consumptionReady) {
      return { status: "ok", detail: "" };
    }
    // Optional panel not configured — also hide strip; empty state lives on cost card.
    return { status: "ok", detail: "" };
  }

  return { status, detail: parts.join(" · ") };
}

/** True when the Database page should show the Usage / cost strip. */
export function shouldShowNeonUsageStrip(usage: NeonOpsUsagePosture): boolean {
  return usage.status !== "ok" || Boolean(usage.detail.trim());
}

/** Hours between ISO timestamps for avg CU. */
export function neonWindowHours(fromIso: string, toIso: string): number {
  const a = Date.parse(fromIso);
  const b = Date.parse(toIso);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0;
  return (b - a) / 3_600_000;
}

export function avgCuFromHours(
  cuHours: number,
  windowHours: number,
): number | null {
  if (windowHours <= 0) return null;
  return cuHours / windowHours;
}

export function mixUsdFromProjectLines(
  projects: ReadonlyArray<{
    costBreakdownUsd: NeonProjectCostLines["costUsd"];
  }>,
): NeonOpsCostMixUsd {
  const mix: NeonOpsCostMixUsd = {
    compute: 0,
    storage: 0,
    pitr: 0,
    extraBranches: 0,
    transfer: 0,
    total: 0,
  };
  for (const p of projects) {
    const c = p.costBreakdownUsd;
    mix.compute += c.compute;
    mix.storage += c.rootStorage + c.childStorage + c.snapshots;
    mix.pitr += c.instantRestore;
    mix.extraBranches += c.extraBranches;
    mix.transfer += c.publicTransfer + c.privateTransfer;
    mix.total += c.total;
  }
  return mix;
}

export function pickNeonNextAction(
  tips: readonly NeonOpsOptimizationTip[],
): NeonOpsOptimizationTip | null {
  return (
    tips.find((t) => t.severity === "action") ??
    tips.find((t) => t.severity === "warn") ??
    null
  );
}

export function unprobedRuntimeStatus(): {
  status: OpsHealthStatus;
  detail: string;
} {
  return {
    status: "ok",
    detail: "Runtime not probed this load",
  };
}

export function defaultNeonWakeMap(): NeonOpsWakeMap {
  return {
    uptimeRobotUrl: WESTARA_PRODUCTION_HEALTH_URL,
    uptimeRobotIsLive:
      WESTARA_PRODUCTION_HEALTH_URL.includes("/api/health/live"),
    refreshPingsDatabase: false,
  };
}

function healthForTips(
  health: NeonOpsDatabaseHealth | null,
): Parameters<typeof buildNeonOptimizationTips>[0]["health"] {
  if (!health) return null;
  return {
    status: health.status,
    db: health.db,
    migrationsOk: health.migrationsOk,
    schemaOk: health.schemaOk,
    envOk: health.envOk,
    databaseRole: health.databaseRole,
    priceCacheStale: health.priceCacheStale,
  };
}

/** Rebuild ranked tips from a (possibly merged) posture report. */
export function rebuildNeonOptimizationTips(
  report: NeonOpsPostureReport,
): NeonOpsOptimizationTip[] {
  return buildNeonOptimizationTips({
    config: report.config,
    app: {
      priceCacheAgeMinutes: report.app.priceCacheAgeMinutes,
      priceCacheStaleForHealth: report.app.priceCacheStaleForHealth,
      lastPriceCronSkipped: report.app.lastPriceCronSkipped,
      marketActiveNow: report.app.marketActiveNow,
    },
    health: healthForTips(report.health),
    inventory: report.inventory,
    cuHours: report.cost?.totals.cuHours ?? null,
    windowHours: report.cost
      ? neonWindowHours(report.cost.mtdFrom, report.cost.to)
      : null,
    publicTransferGb: report.cost?.totals.publicTransferGb ?? null,
    billableBranchMonths:
      report.cost?.projects[0]?.billableBranchMonths ?? null,
    instantRestoreGbMonths:
      report.cost?.projects[0]?.instantRestoreGbMonths ?? null,
    consumptionError: report.cost?.fetchError ?? null,
    nowMs: Date.parse(report.generatedAt),
  });
}

/**
 * Cost/config refresh (`?runtime=0`) must not drop a previous ping's health,
 * cron signals, or health/cron-derived next-actions.
 */
export function mergeNeonPostureKeepingRuntime(
  previous: NeonOpsPostureReport | undefined,
  next: NeonOpsPostureReport,
): NeonOpsPostureReport {
  if (next.runtimeProbed || !previous) return next;
  const cuHours = next.cost?.totals.cuHours ?? null;
  const windowHours = next.cost
    ? neonWindowHours(next.cost.mtdFrom, next.cost.to)
    : null;
  const merged: NeonOpsPostureReport = {
    ...next,
    health: previous.health,
    runtimeProbed: previous.runtimeProbed,
    status: previous.health ? previous.status : next.status,
    detail: previous.health ? previous.detail : next.detail,
    app: {
      ...next.app,
      priceCacheAgeMinutes:
        next.app.priceCacheAgeMinutes ?? previous.app.priceCacheAgeMinutes,
      priceCacheStaleForHealth:
        next.app.priceCacheAgeMinutes != null
          ? next.app.priceCacheStaleForHealth
          : previous.app.priceCacheStaleForHealth,
      lastPriceCronAt: next.app.lastPriceCronAt ?? previous.app.lastPriceCronAt,
      lastPriceCronSkipped:
        next.app.lastPriceCronSkipped ?? previous.app.lastPriceCronSkipped,
      lastPriceCronOk: next.app.lastPriceCronOk ?? previous.app.lastPriceCronOk,
      lastPriceCronDetail:
        next.app.lastPriceCronDetail ?? previous.app.lastPriceCronDetail,
    },
  };
  merged.usage = resolveNeonOpsUsagePosture({
    config: merged.config,
    consumptionError: merged.cost?.fetchError ?? null,
    avgCu:
      cuHours != null && windowHours != null
        ? avgCuFromHours(cuHours, windowHours)
        : null,
    priceCacheStaleForHealth: merged.app.priceCacheStaleForHealth,
    priceCacheAgeMinutes: merged.app.priceCacheAgeMinutes,
  });
  merged.tips = rebuildNeonOptimizationTips(merged);
  return merged;
}

export { cuSecondsToCuHours };
