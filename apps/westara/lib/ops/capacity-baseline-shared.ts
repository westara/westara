/**
 * Pure helpers for SaaS capacity baseline (roadmap Phase 0.3 / 4.1).
 * Measurement SQL lives in the ops script; this module formats + red-lines only.
 */

import {
  PRICE_REFRESH_CRON_SHARDS,
  projectRefreshP95WithShards,
  recommendRefreshShards,
} from "@/lib/cron/cron-fan-out-shared";

export const CAPACITY_DEFAULT_REFRESH_TIMEOUT_S = 300;

/** Documented default: refresh p95 > this fraction of maxDuration → must shard. */
export const CAPACITY_DEFAULT_RED_LINE_RATIO = 200 / 300;

/**
 * Capacity queries need a role that can see all tenants + global cron audit rows.
 * `captain_app` under FORCE RLS only sees the session tenant (and cannot read
 * cron audit rows with user_id null) — numbers would be silently wrong.
 */
export function isCapacityDbRoleSafe(role: string | null | undefined): boolean {
  if (!role?.trim()) return false;
  const r = role.trim().toLowerCase();
  if (r === "captain_app") return false;
  return true;
}

export function capacityDbRoleRejectionMessage(role: string | null): string {
  if (!role) {
    return "Could not parse database role from connection string. Use DATABASE_URL_UNPOOLED (owner).";
  }
  if (role.toLowerCase() === "captain_app") {
    return (
      "DATABASE role is captain_app — under FORCE RLS, holdings/cron stats are tenant-scoped and will under-count. " +
      "Re-run with DATABASE_URL_UNPOOLED or DATABASE_SERVICE_URL (owner/direct)."
    );
  }
  return `DATABASE role "${role}" is not suitable for capacity baseline.`;
}

export type CapacityFleetSnapshot = {
  /** Distinct users with at least one holding row. */
  usersWithHoldings: number;
  /** Total holding rows. */
  holdingRows: number;
  /** Average distinct symbols per user that has holdings (0 if none). */
  avgSymbolsPerUser: number;
  /** Max distinct symbols on a single user. */
  maxSymbolsPerUser: number;
};

export type CapacityCronDurationStat = {
  action: string;
  samples: number;
  p50Ms: number | null;
  p95Ms: number | null;
  maxMs: number | null;
};

export type CapacityBaselineReport = {
  measuredAt: string;
  fleets: CapacityFleetSnapshot;
  cron: CapacityCronDurationStat[];
  redLine: {
    refreshTimeoutMs: number;
    refreshP95RedLineMs: number;
    refreshP95Ms: number | null;
    refreshExceedsRedLine: boolean | null;
    note: string;
  };
  projections: {
    linearAt300FleetsRefreshP95Ms: number | null;
    linearAt500FleetsRefreshP95Ms: number | null;
    linearAt1000FleetsRefreshP95Ms: number | null;
    twoComponentAt500WithCurrentShardsMs: number | null;
    twoComponentAt500RecommendedShardsMs: number | null;
    recommendedShardsAt500: number;
    currentShards: number;
  };
};

export function percentileSorted(
  sortedAsc: number[],
  p: number,
): number | null {
  if (sortedAsc.length === 0) return null;
  if (p <= 0) return sortedAsc[0] ?? null;
  if (p >= 1) return sortedAsc[sortedAsc.length - 1] ?? null;
  const idx = Math.ceil(p * sortedAsc.length) - 1;
  return sortedAsc[Math.max(0, Math.min(sortedAsc.length - 1, idx))] ?? null;
}

export function statsFromDurations(
  action: string,
  durationsMs: number[],
): CapacityCronDurationStat {
  const sorted = [...durationsMs]
    .filter((n) => Number.isFinite(n) && n >= 0)
    .sort((a, b) => a - b);
  return {
    action,
    samples: sorted.length,
    p50Ms: percentileSorted(sorted, 0.5),
    p95Ms: percentileSorted(sorted, 0.95),
    maxMs: sorted.length ? (sorted[sorted.length - 1] ?? null) : null,
  };
}

export function projectLinearMs(
  currentMs: number | null,
  currentFleets: number,
  targetFleets: number,
): number | null {
  if (currentMs == null || currentFleets <= 0 || targetFleets <= 0) return null;
  return Math.round((currentMs * targetFleets) / currentFleets);
}

export function buildCapacityBaselineReport(input: {
  fleets: CapacityFleetSnapshot;
  cron: CapacityCronDurationStat[];
  measuredAt?: string;
  refreshTimeoutMs?: number;
  redLineRatio?: number;
}): CapacityBaselineReport {
  const refreshTimeoutMs =
    input.refreshTimeoutMs ?? CAPACITY_DEFAULT_REFRESH_TIMEOUT_S * 1000;
  const redLineRatio = input.redLineRatio ?? CAPACITY_DEFAULT_RED_LINE_RATIO;
  const refreshP95RedLineMs = Math.round(refreshTimeoutMs * redLineRatio);

  const refreshStat =
    input.cron.find((c) => c.action === "cron.price_refresh") ?? null;
  const refreshP95Ms = refreshStat?.p95Ms ?? null;
  const refreshExceedsRedLine =
    refreshP95Ms == null ? null : refreshP95Ms > refreshP95RedLineMs;

  const fleets = input.fleets.usersWithHoldings;

  return {
    measuredAt: input.measuredAt ?? new Date().toISOString(),
    fleets: input.fleets,
    cron: input.cron,
    redLine: {
      refreshTimeoutMs,
      refreshP95RedLineMs,
      refreshP95Ms,
      refreshExceedsRedLine,
      note: "Red-line: price refresh p95 > 200s of 300s timeout budget → must shard (roadmap Phase 0.3 / 4.1).",
    },
    projections: {
      linearAt300FleetsRefreshP95Ms: projectLinearMs(refreshP95Ms, fleets, 300),
      linearAt500FleetsRefreshP95Ms: projectLinearMs(refreshP95Ms, fleets, 500),
      linearAt1000FleetsRefreshP95Ms: projectLinearMs(
        refreshP95Ms,
        fleets,
        1000,
      ),
      twoComponentAt500WithCurrentShardsMs: projectRefreshP95WithShards({
        currentFleets: fleets,
        refreshP95Ms,
        targetFleets: 500,
        shards: PRICE_REFRESH_CRON_SHARDS,
      }),
      twoComponentAt500RecommendedShardsMs: projectRefreshP95WithShards({
        currentFleets: fleets,
        refreshP95Ms,
        targetFleets: 500,
        shards: recommendRefreshShards({
          currentFleets: fleets,
          refreshP95Ms,
          redLineMs: refreshP95RedLineMs,
          targetFleets: 500,
        }),
      }),
      recommendedShardsAt500: recommendRefreshShards({
        currentFleets: fleets,
        refreshP95Ms,
        redLineMs: refreshP95RedLineMs,
        targetFleets: 500,
      }),
      currentShards: PRICE_REFRESH_CRON_SHARDS,
    },
  };
}

export function formatCapacityBaselineReport(
  report: CapacityBaselineReport,
): string {
  const lines: string[] = [
    `Capacity baseline @ ${report.measuredAt}`,
    "",
    "Fleets",
    `  usersWithHoldings: ${report.fleets.usersWithHoldings}`,
    `  holdingRows:       ${report.fleets.holdingRows}`,
    `  avgSymbols/user:   ${report.fleets.avgSymbolsPerUser.toFixed(2)}`,
    `  maxSymbols/user:   ${report.fleets.maxSymbolsPerUser}`,
    "",
    "Cron durations (from audit_log metadata.durationMs)",
  ];

  if (report.cron.length === 0) {
    lines.push("  (no samples)");
  } else {
    for (const c of report.cron) {
      lines.push(
        `  ${c.action}: n=${c.samples} p50=${fmtMs(c.p50Ms)} p95=${fmtMs(c.p95Ms)} max=${fmtMs(c.maxMs)}`,
      );
    }
  }

  lines.push(
    "",
    "Red-line (price refresh)",
    `  timeout budget:    ${report.redLine.refreshTimeoutMs}ms`,
    `  red-line p95:      ${report.redLine.refreshP95RedLineMs}ms`,
    `  observed p95:      ${fmtMs(report.redLine.refreshP95Ms)}`,
    `  exceeds red-line:  ${String(report.redLine.refreshExceedsRedLine)}`,
    `  note: ${report.redLine.note}`,
    "",
    "Linear projections of refresh p95 (pessimistic — includes fixed cache)",
    `  @300 fleets:  ${fmtMs(report.projections.linearAt300FleetsRefreshP95Ms)}`,
    `  @500 fleets:  ${fmtMs(report.projections.linearAt500FleetsRefreshP95Ms)}`,
    `  @1000 fleets: ${fmtMs(report.projections.linearAt1000FleetsRefreshP95Ms)}`,
    "",
    "Fan-out (hash shards + two-component: ~65% cache / 35% apply)",
    `  current shards:              ${report.projections.currentShards}`,
    `  recommended shards @500:     ${report.projections.recommendedShardsAt500}`,
    `  @500 with current shards:    ${fmtMs(report.projections.twoComponentAt500WithCurrentShardsMs)}`,
    `  @500 with recommended:       ${fmtMs(report.projections.twoComponentAt500RecommendedShardsMs)}`,
  );

  return lines.join("\n");
}

function fmtMs(ms: number | null): string {
  if (ms == null) return "n/a";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}
