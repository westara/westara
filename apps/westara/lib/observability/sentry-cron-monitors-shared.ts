/**
 * Sentry cron monitor definitions. Pure data, no SDK import.
 * The schedule must match `apps/westara/vercel.json` (a test pins it).
 */

export type SentryCronMonitorConfig = {
  schedule: { type: "crontab"; value: string };
  /** Minutes after the slot before a missing check-in counts as missed. */
  checkinMargin: number;
  /** Minutes an `in_progress` check-in may run before it counts as failed. */
  maxRuntime: number;
  timezone: string;
  /** Consecutive failed check-ins before Sentry opens an issue. */
  failureIssueThreshold: number;
  recoveryThreshold: number;
};

export type SentryCronMonitorDefinition = {
  slug: string;
  /** Route path in `vercel.json` that this monitor tracks. */
  cronPath: string;
  config: SentryCronMonitorConfig;
};

/** Referral reward settle, daily 08:20 UTC (vercel.json `20 8 * * *`). */
export const REFERRAL_SETTLE_CRON_MONITOR = {
  slug: "referral-reward-settle",
  cronPath: "/api/referral/settle-cron",
  config: {
    schedule: { type: "crontab", value: "20 8 * * *" },
    // Vercel cron can start late and the run first wakes Neon.
    checkinMargin: 30,
    maxRuntime: 10,
    timezone: "UTC",
    // Money path: one missed or failed run is enough.
    failureIssueThreshold: 1,
    recoveryThreshold: 1,
  },
} as const satisfies SentryCronMonitorDefinition;
