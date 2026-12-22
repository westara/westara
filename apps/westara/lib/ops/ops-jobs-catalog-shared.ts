/**
 * Scheduled Ops jobs catalog — Vercel cron SSOT for Cockpit Jobs.
 * Client-safe: labels, cadence, Neon-wake, tips. No secrets.
 *
 * Keep in sync with apps/westara/vercel.json `crons`.
 * Auth paths that are not scheduled (legacy BTCPay renewal) stay in CRON_PATHS
 * but are not listed here.
 */

import { ETORO_CONNECT_STALE_SYNC_HOURS } from "@/lib/ops/etoro-connect-ops-shared";
import type {
  OpsHealthStatus,
  OpsPlatformJobStatus,
} from "@/lib/ops/platform-health-shared";

export type OpsJobCatalogEntry = {
  cronPath: string;
  label: string;
  /** Human cadence — not crontab. */
  schedule: string;
  wakesNeon: boolean;
  staleMinutes: number;
  /** Domain page when the job has one. */
  href?: string;
};

const DAY_MINUTES = 24 * 60;
const BROKER_STALE_MINUTES = ETORO_CONNECT_STALE_SYNC_HOURS * 60;

export const OPS_JOB_CATALOG: readonly OpsJobCatalogEntry[] = [
  {
    cronPath: "/api/prices/refresh",
    label: "Price refresh",
    schedule: ":00/:30 04–20 UTC, 22:00 + 01:00 UTC at night",
    wakesNeon: true,
    // Night ticks are 3 h apart (22:00 → 01:00 → 04:00 UTC).
    staleMinutes: 190,
    href: "/ops/market-data",
  },
  {
    cronPath: "/api/alerts/check",
    label: "Alerts",
    schedule: "hourly 04–21 UTC, 22:00 + 01:00 UTC at night",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
  },
  {
    cronPath: "/api/momentum/compute",
    label: "Momentum compute",
    schedule: "05:00 UTC daily",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
  },
  {
    cronPath: "/api/momentum/backfill",
    label: "Momentum backfill",
    schedule: "02:00 UTC daily",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
  },
  {
    cronPath: "/api/fleet/reconcile",
    label: "Fleet reconcile",
    schedule: "03:00 UTC daily",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
  },
  {
    cronPath: "/api/bank-ais/cron-sync",
    label: "Open Banking AIS sync",
    schedule: "06:00 UTC daily",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
    href: "/ops/connect",
  },
  {
    cronPath: "/api/bank-ais/cron-disconnect",
    label: "Open Banking AIS disconnect finalize",
    schedule: "hourly 04–20 UTC, 22:00 + 01:00 UTC at night",
    wakesNeon: true,
    // Night ticks share the price slots, 3 h apart (22:00 → 01:00 → 04:00 UTC).
    staleMinutes: 190,
    href: "/ops/connect",
  },
  {
    cronPath: "/api/etoro-connect/sync-cron",
    label: "eToro Read-key sync",
    schedule: "06:15 UTC daily",
    wakesNeon: true,
    staleMinutes: BROKER_STALE_MINUTES,
    href: "/ops/connect?tab=brokers",
  },
  {
    cronPath: "/api/wealthapi-connect/sync-cron",
    label: "WealthAPI broker-rail sync",
    schedule: "06:30 UTC daily",
    wakesNeon: true,
    staleMinutes: BROKER_STALE_MINUTES,
    href: "/ops/connect?tab=brokers",
  },
  {
    cronPath: "/api/ibkr-connect/sync-cron",
    label: "IBKR Flex sync",
    schedule: "06:45 UTC daily",
    wakesNeon: true,
    staleMinutes: BROKER_STALE_MINUTES,
    href: "/ops/connect?tab=brokers",
  },
  {
    cronPath: "/api/watchlist/pulse-cron",
    label: "Watchlist pulse",
    schedule: "07:00 UTC daily",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
  },
  {
    cronPath: "/api/billing/btcpay/lifecycle-cron",
    label: "BTCPay renew + expire",
    schedule: "08:00 UTC daily",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
    href: "/ops/infra?tab=bitcoin",
  },
  {
    cronPath: "/api/billing/signup-trial/expire-cron",
    label: "Signup trial → Free",
    schedule: "08:15 UTC daily",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
    href: "/ops/infra",
  },
  {
    cronPath: "/api/referral/settle-cron",
    label: "Referral reward settle",
    schedule: "08:20 UTC daily",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
  },
  {
    cronPath: "/api/auth/sessions-cleanup-cron",
    label: "Active session cleanup",
    schedule: "04:30 UTC daily",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
  },
  {
    cronPath: "/api/feedback/purge-cron",
    label: "Feedback purge",
    schedule: "04:45 UTC daily",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
  },
  {
    cronPath: "/api/ops/support/waiting-close-cron",
    label: "Support waiting close",
    schedule: "04:40 UTC daily",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
    href: "/ops/support",
  },
  {
    cronPath: "/api/ops/support/purge-cron",
    label: "Support retention purge",
    schedule: "04:42 UTC daily",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
    href: "/ops/support",
  },
  {
    cronPath: "/api/auth/signup-attribution-purge-cron",
    label: "Sign-up source purge",
    schedule: "04:50 UTC Mondays",
    wakesNeon: true,
    // Weekly; allow a day of slack past the 7-day gap.
    staleMinutes: 8 * DAY_MINUTES,
  },
  {
    cronPath: "/api/analytics/posthog-deletion-retry-cron",
    label: "PostHog deletion retry",
    schedule: "05:05 UTC daily",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
  },
  {
    cronPath: "/api/comms/notes-consent-purge-cron",
    label: "Notes consent purge",
    schedule: "04:55 UTC daily",
    wakesNeon: true,
    staleMinutes: DAY_MINUTES,
  },
  {
    cronPath: "/api/btc-watch/sync-cron",
    label: "Bitcoin watch-only sync",
    schedule: "hourly at :30 04–21 UTC, 22:00 + 01:00 UTC at night",
    wakesNeon: true,
    // Longest gap: 01:00 → 04:30 UTC.
    staleMinutes: 4 * 60,
    href: "/ops/btc",
  },
];

export function opsJobCatalogByPath(
  cronPath: string | null | undefined,
): OpsJobCatalogEntry | null {
  if (!cronPath) return null;
  return OPS_JOB_CATALOG.find((row) => row.cronPath === cronPath) ?? null;
}

export function opsJobStaleMinutes(cronPath: string): number {
  return opsJobCatalogByPath(cronPath)?.staleMinutes ?? DAY_MINUTES;
}

export type OpsJobTip = {
  id: string;
  severity: "info" | "warn" | "action";
  title: string;
  detail: string;
  href?: string;
  cta?: string;
};

export function sortOpsJobTips(tips: readonly OpsJobTip[]): OpsJobTip[] {
  const rank = { action: 0, warn: 1, info: 2 };
  return [...tips].sort((a, b) => {
    const d = rank[a.severity] - rank[b.severity];
    if (d !== 0) return d;
    return a.id.localeCompare(b.id);
  });
}

export function pickOpsJobsNextAction(
  tips: readonly OpsJobTip[],
): OpsJobTip | null {
  return (
    tips.find((t) => t.severity === "action") ??
    tips.find((t) => t.severity === "warn") ??
    null
  );
}

export function formatOpsJobLastOutcome(job: OpsPlatformJobStatus): string {
  if (!job.recorded || !job.lastRunAt) return "No run recorded";
  if (job.lastRunOutcome === "failure") return "Failed";
  if (job.lastSkipped) return "Skipped";
  return "Ran";
}

export type OpsJobsDecisionSummary = {
  status: OpsHealthStatus;
  headline: string;
  recorded: number;
  total: number;
  failedCount: number;
  unrecordedCount: number;
  skippedCount: number;
  lastFailureLabel: string | null;
};

export function buildOpsJobsDecisionSummary(
  jobs: readonly OpsPlatformJobStatus[],
): OpsJobsDecisionSummary {
  const total = jobs.length;
  const recorded = jobs.filter((j) => j.recorded).length;
  const failed = jobs.filter(
    (j) => j.lastRunOutcome === "failure" || j.status === "error",
  );
  const unrecorded = jobs.filter((j) => !j.recorded);
  const skipped = jobs.filter((j) => j.recorded && Boolean(j.lastSkipped));
  const lastFailure = failed[0] ?? null;

  let status: OpsHealthStatus = "ok";
  if (failed.length > 0) status = "error";
  else if (unrecorded.length > 0 || jobs.some((j) => j.status === "warn")) {
    status = "warn";
  }

  let headline: string;
  if (failed.length > 0) {
    headline = `${failed.length} failed`;
  } else if (unrecorded.length > 0) {
    headline = `${unrecorded.length} not recorded`;
  } else if (skipped.length > 0 && skipped.length === recorded) {
    headline = "All recorded skipped (healthy)";
  } else if (skipped.length > 0) {
    headline = `${recorded}/${total} recorded · ${skipped.length} skipped (healthy)`;
  } else {
    headline = `${recorded}/${total} recorded last succeeded`;
  }

  return {
    status,
    headline,
    recorded,
    total,
    failedCount: failed.length,
    unrecordedCount: unrecorded.length,
    skippedCount: skipped.length,
    lastFailureLabel: lastFailure?.label ?? null,
  };
}

export function buildOpsJobsTips(input: {
  jobs: readonly OpsPlatformJobStatus[];
}): OpsJobTip[] {
  const tips: OpsJobTip[] = [];
  const price = input.jobs.find((j) => j.cronPath === "/api/prices/refresh");
  const ais = input.jobs.find((j) => j.cronPath === "/api/bank-ais/cron-sync");

  for (const job of input.jobs) {
    const entry = opsJobCatalogByPath(job.cronPath);
    const href = entry?.href ?? "/ops#jobs";

    if (job.lastRunOutcome === "failure") {
      tips.push({
        id: `cron-failed:${job.jobId}`,
        severity: "action",
        title: `${job.label} failed`,
        detail: job.detail || "Last recorded run reported failure.",
        href,
        cta: entry?.href ? "Open page" : "View jobs",
      });
    } else if (!job.recorded) {
      tips.push({
        id: `cron-unrecorded:${job.jobId}`,
        severity: "action",
        title: `${job.label} has no run recorded`,
        detail:
          "This job is on the Vercel schedule but audit_log has no cron.* row. Confirm CRON_SECRET and that the handler calls runCronJob.",
        href: "/ops/audit?actionCategory=cron",
        cta: "Audit",
      });
    } else if (job.status === "warn" || job.status === "error") {
      tips.push({
        id: `cron-stale:${job.jobId}`,
        severity: "warn",
        title: `${job.label} is stale`,
        detail: job.detail || "Last run is older than this job’s window.",
        href,
      });
    }

    const partial = job.partialFailureCount ?? 0;
    if (job.recorded && job.lastRunOutcome !== "failure" && partial > 0) {
      const tenantWalker =
        job.cronPath === "/api/fleet/reconcile" ||
        job.cronPath === "/api/bank-ais/cron-sync" ||
        job.cronPath === "/api/etoro-connect/sync-cron" ||
        job.cronPath === "/api/wealthapi-connect/sync-cron" ||
        job.cronPath === "/api/ibkr-connect/sync-cron" ||
        job.cronPath === "/api/btc-watch/sync-cron";
      tips.push({
        id: `cron-users-failed:${job.jobId}`,
        severity: "warn",
        title: tenantWalker
          ? `${job.label} reported ${partial} tenant failure${partial === 1 ? "" : "s"}`
          : `${job.label} reported ${partial} pass error${partial === 1 ? "" : "s"}`,
        detail: tenantWalker
          ? "The job itself succeeded so other tenants still ran. Open the row history, then the domain page."
          : "The cron finished. Open the row history — these are pass errors, not missing tenant heals.",
        href,
      });
    }
  }

  if (price?.lastSkipped && price.lastSkipReason === "off_hours_fresh") {
    tips.push({
      id: "price-cron-skip",
      severity: "info",
      title: "Price cron skipped — off-hours cache fresh",
      detail:
        "Marks are inside the off-hours window. Marks and served-by live on Market data, not here.",
      href: "/ops/market-data",
      cta: "Market data",
    });
  }

  if (ais?.lastSkipped && ais.lastSkipReason === "not_configured") {
    tips.push({
      id: "ais-skip-unconfigured",
      severity: "info",
      title: "AIS cron skipped — not configured",
      detail:
        "Healthy until Connectors expect live AIS. File import stays first-class.",
      href: "/ops/connect",
      cta: "Connect",
    });
  }

  if (tips.every((t) => t.severity === "info") || tips.length === 0) {
    tips.push({
      id: "neon-wake-price",
      severity: "info",
      title: "Price refresh is the main Neon wake",
      detail:
        "Market hours open Postgres every 30 minutes. Off hours only the 3-hour check grid does, so Neon can suspend in between. Cost and CU cap live on Database.",
      href: "/ops/neon",
      cta: "Database",
    });
  }

  return sortOpsJobTips(tips);
}
