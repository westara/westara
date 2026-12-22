/**
 * Ops import health — pure aggregates only (no filenames, rows content, or money).
 * Portfolio jobs from `import_jobs`; bank file activity from import-hashed actuals.
 */

import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";

export const DEFAULT_IMPORT_STATS_WINDOW_DAYS = 7;
export const MAX_IMPORT_STATS_WINDOW_DAYS = 90;
export const MIN_IMPORT_STATS_WINDOW_DAYS = 1;

/** Terminal + in-flight statuses on import_jobs. */
export type ImportJobStatusBucket =
  | "pending"
  | "parsing"
  | "validating"
  | "importing"
  | "completed"
  | "failed"
  | "other";

export type ImportJobStatusCount = {
  status: ImportJobStatusBucket;
  count: number;
};

export type OpsImportStatsSnapshot = {
  /** UTC window when the query ran. */
  asOf: string;
  /** Rolling window length in days. */
  windowDays: number;
  /** ISO start of window (inclusive). */
  windowStart: string;

  // —— Portfolio (import_jobs) ——
  /** Jobs created in window (fixture tenants excluded). */
  portfolioJobs: number;
  portfolioCompleted: number;
  portfolioFailed: number;
  /** pending | parsing | validating | importing */
  portfolioInFlight: number;
  /**
   * completed / (completed + failed). Null when no terminal jobs.
   */
  portfolioSuccessRate: number | null;
  /** Distinct real captains with ≥1 job in window. */
  portfolioImporters: number;
  /** Median job duration ms (started→completed), completed only. Null if <1. */
  portfolioMedianDurationMs: number | null;
  /** Sum of rowsImported for completed jobs (volume signal, not money). */
  portfolioRowsImported: number;
  byStatus: ImportJobStatusCount[];

  // —— Bank file activity (budget_transactions with bankcsv: import_hash) ——
  /**
   * Distinct real captains who saved ≥1 bank *file* actual (`bankcsv:…`) in the window.
   * Open Banking AIS (`bankais:…`) is excluded. Not a success/fail rate.
   */
  bankImporters: number;
  /** Bank CSV/CAMT actual lines created in the window. */
  bankImportedLines: number;

  /** Derived cockpit health. */
  status: OpsHealthStatus;
  detail: string;
};

export function clampImportStatsWindowDays(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_IMPORT_STATS_WINDOW_DAYS;
  return Math.min(
    MAX_IMPORT_STATS_WINDOW_DAYS,
    Math.max(MIN_IMPORT_STATS_WINDOW_DAYS, Math.round(raw)),
  );
}

export function bucketImportJobStatus(status: string): ImportJobStatusBucket {
  switch (status) {
    case "pending":
    case "parsing":
    case "validating":
    case "importing":
    case "completed":
    case "failed":
      return status;
    default:
      return "other";
  }
}

export function isInFlightImportStatus(status: ImportJobStatusBucket): boolean {
  return (
    status === "pending" ||
    status === "parsing" ||
    status === "validating" ||
    status === "importing"
  );
}

/**
 * completed / (completed + failed). Null when no terminal outcomes.
 */
export function computeImportSuccessRate(
  completed: number,
  failed: number,
): number | null {
  const terminal = completed + failed;
  if (terminal <= 0) return null;
  return completed / terminal;
}

/** Median of a non-empty number list (sorted copy). */
export function medianNumber(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? null;
  const lo = sorted[mid - 1];
  const hi = sorted[mid];
  if (lo == null || hi == null) return null;
  return (lo + hi) / 2;
}

/**
 * Health from portfolio job outcomes.
 * - error: fail rate ≥ 35% with ≥3 terminal jobs, or any failed with 0 completed and ≥2 jobs
 * - warn: fail rate ≥ 15% with ≥3 terminal, or in-flight backlog ≥ 5
 * - ok: otherwise (including quiet / no jobs)
 */
export function deriveImportHealthStatus(input: {
  completed: number;
  failed: number;
  inFlight: number;
  jobs: number;
}): OpsHealthStatus {
  const { completed, failed, inFlight, jobs } = input;
  const terminal = completed + failed;
  const rate = computeImportSuccessRate(completed, failed);
  const failRate = rate == null ? 0 : 1 - rate;

  if (failed >= 2 && completed === 0 && jobs >= 2) return "error";
  if (terminal >= 3 && failRate >= 0.35) return "error";
  if (terminal >= 3 && failRate >= 0.15) return "warn";
  if (inFlight >= 5) return "warn";
  return "ok";
}

export function formatImportHealthDetail(input: {
  status: OpsHealthStatus;
  jobs: number;
  completed: number;
  failed: number;
  successRate: number | null;
  bankImporters: number;
}): string {
  const { jobs, completed, failed, successRate, bankImporters } = input;
  if (jobs === 0 && bankImporters === 0) {
    return "No portfolio jobs or bank file imports in window";
  }
  const parts: string[] = [];
  if (jobs > 0) {
    const rateLabel =
      successRate == null
        ? "no terminal yet"
        : `${Math.round(successRate * 100)}\u00a0% ok`;
    parts.push(
      `Portfolio ${jobs} job${jobs === 1 ? "" : "s"} · ${completed} done · ${failed} failed · ${rateLabel}`,
    );
  }
  if (bankImporters > 0) {
    parts.push(
      `Bank file ${bankImporters} importer${bankImporters === 1 ? "" : "s"}`,
    );
  }
  return parts.join(" · ");
}

export function formatImportSuccessRate(
  rate: number | null | undefined,
): string {
  if (rate == null || !Number.isFinite(rate)) return "—";
  return `${Math.round(rate * 100)}\u00a0%`;
}

export type OpsImportTip = {
  id: string;
  severity: "info" | "warn" | "action";
  title: string;
  detail: string;
};

export function pickImportNextAction(
  tips: readonly OpsImportTip[],
): OpsImportTip | null {
  return (
    tips.find((t) => t.severity === "action") ??
    tips.find((t) => t.severity === "warn") ??
    null
  );
}

export function buildImportTips(
  snap: Pick<
    OpsImportStatsSnapshot,
    | "status"
    | "portfolioFailed"
    | "portfolioCompleted"
    | "portfolioInFlight"
    | "portfolioSuccessRate"
    | "windowDays"
  >,
): OpsImportTip[] {
  const tips: OpsImportTip[] = [];
  if (snap.portfolioFailed > 0 && snap.status === "error") {
    tips.push({
      id: "import-failed",
      severity: "action",
      title: `${snap.portfolioFailed} portfolio import${snap.portfolioFailed === 1 ? "" : "s"} failed in ${snap.windowDays}d`,
      detail:
        "Counts only — no filenames. Ask the captain to retry from Import, or check Cockpit jobs if parse is stuck.",
    });
  } else if (
    snap.portfolioFailed > 0 &&
    snap.portfolioSuccessRate != null &&
    snap.portfolioSuccessRate < 0.85
  ) {
    tips.push({
      id: "import-fail-rate",
      severity: "warn",
      title: `Portfolio success ${Math.round(snap.portfolioSuccessRate * 100)}\u00a0% in ${snap.windowDays}d`,
      detail: `${snap.portfolioCompleted} completed · ${snap.portfolioFailed} failed. File import stays first-class.`,
    });
  }

  if (snap.portfolioInFlight >= 5) {
    tips.push({
      id: "import-inflight",
      severity: "warn",
      title: `${snap.portfolioInFlight} import jobs still in flight`,
      detail:
        "Parsing/validating/importing. A stuck backlog usually means a worker died mid-job.",
    });
  }

  const rank = { action: 0, warn: 1, info: 2 };
  return tips.sort((a, b) => {
    const d = rank[a.severity] - rank[b.severity];
    if (d !== 0) return d;
    return a.id.localeCompare(b.id);
  });
}

export function formatDurationMs(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const mins = ms / 60_000;
  if (mins < 60) return `${mins.toFixed(1)}m`;
  return `${(mins / 60).toFixed(1)}h`;
}

export function buildImportStatsSnapshot(input: {
  asOf: string;
  windowDays: number;
  windowStart: string;
  byStatus: ReadonlyArray<{ status: string; count: number }>;
  portfolioImporters: number;
  portfolioRowsImported: number;
  durationMsSamples: readonly number[];
  bankImporters: number;
  bankImportedLines: number;
}): OpsImportStatsSnapshot {
  const counts = new Map<ImportJobStatusBucket, number>();
  for (const row of input.byStatus) {
    const bucket = bucketImportJobStatus(row.status);
    counts.set(bucket, (counts.get(bucket) ?? 0) + row.count);
  }

  const byStatus: ImportJobStatusCount[] = (
    [
      "completed",
      "failed",
      "importing",
      "pending",
      "parsing",
      "validating",
      "other",
    ] as const
  )
    .map((status) => ({ status, count: counts.get(status) ?? 0 }))
    .filter((row) => row.count > 0);

  const portfolioCompleted = counts.get("completed") ?? 0;
  const portfolioFailed = counts.get("failed") ?? 0;
  let portfolioInFlight = 0;
  for (const status of [
    "pending",
    "parsing",
    "validating",
    "importing",
  ] as const) {
    portfolioInFlight += counts.get(status) ?? 0;
  }
  const portfolioJobs = [...counts.values()].reduce((a, b) => a + b, 0);
  const portfolioSuccessRate = computeImportSuccessRate(
    portfolioCompleted,
    portfolioFailed,
  );
  const status = deriveImportHealthStatus({
    completed: portfolioCompleted,
    failed: portfolioFailed,
    inFlight: portfolioInFlight,
    jobs: portfolioJobs,
  });
  const detail = formatImportHealthDetail({
    status,
    jobs: portfolioJobs,
    completed: portfolioCompleted,
    failed: portfolioFailed,
    successRate: portfolioSuccessRate,
    bankImporters: input.bankImporters,
  });

  return {
    asOf: input.asOf,
    windowDays: input.windowDays,
    windowStart: input.windowStart,
    portfolioJobs,
    portfolioCompleted,
    portfolioFailed,
    portfolioInFlight,
    portfolioSuccessRate,
    portfolioImporters: input.portfolioImporters,
    portfolioMedianDurationMs: medianNumber(input.durationMsSamples),
    portfolioRowsImported: input.portfolioRowsImported,
    byStatus,
    bankImporters: input.bankImporters,
    bankImportedLines: input.bankImportedLines,
    status,
    detail,
  };
}

export function emptyImportStatsSnapshot(
  windowDays = DEFAULT_IMPORT_STATS_WINDOW_DAYS,
  now = new Date(),
): OpsImportStatsSnapshot {
  const days = clampImportStatsWindowDays(windowDays);
  const windowStart = new Date(now);
  windowStart.setUTCDate(windowStart.getUTCDate() - days);
  return buildImportStatsSnapshot({
    asOf: now.toISOString(),
    windowDays: days,
    windowStart: windowStart.toISOString(),
    byStatus: [],
    portfolioImporters: 0,
    portfolioRowsImported: 0,
    durationMsSamples: [],
    bankImporters: 0,
    bankImportedLines: 0,
  });
}
