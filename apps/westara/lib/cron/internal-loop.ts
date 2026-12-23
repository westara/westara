/**
 * Job scheduler for the self-host image (Docker, StartOS).
 *
 * The hosted service uses Vercel Cron (vercel.json). A self-hosted box has no
 * scheduler, so a second process of the same image calls the same HTTP jobs
 * with the same bearer. It never touches the database, and a failed job only
 * leaves a log line: the app and its ready probe do not depend on it.
 *
 * Runs in plain Node outside Next (scripts/run-internal-cron.mts), so this
 * file must not import "server-only" or anything that opens a connection.
 */

import { resolveDeploymentModeFromEnv } from "@captain/deployment-shared/mode-shared";
import { parseTriStateEnvFlag } from "@captain/deployment-shared/registration-shared";

type Env = Record<string, string | undefined>;

/** Interval jobs count from midnight UTC; daily jobs use the local clock. */
type Schedule =
  | { everyMinutes: number; offsetMinutes?: number }
  | { dailyAt: `${number}:${number}` };

export type InternalCronJob = {
  /** Pathname must be in CRON_PATHS; a query string is allowed. */
  path: string;
  schedule: Schedule;
  /** Env switch of an optional connection. The job is left out unless it is on. */
  onlyWhen?: string;
  /** Also run once when the scheduler starts. */
  runOnStart?: boolean;
};

export const INTERNAL_CRON_JOBS: readonly InternalCronJob[] = [
  // One household needs one shard. A new install gets prices right away.
  // The job skips prices younger than 25 minutes, and health calls them old at
  // 35. Every 10 minutes always hits that window; every 30 can miss it.
  {
    path: "/api/prices/refresh?shard=0&shards=1",
    schedule: { everyMinutes: 10 },
    runOnStart: true,
  },
  { path: "/api/alerts/check", schedule: { everyMinutes: 60 } },
  {
    path: "/api/btc-watch/sync-cron",
    schedule: { everyMinutes: 60, offsetMinutes: 30 },
  },
  { path: "/api/momentum/backfill", schedule: { dailyAt: "02:00" } },
  { path: "/api/fleet/reconcile", schedule: { dailyAt: "03:00" } },
  { path: "/api/mcp/retention-cron", schedule: { dailyAt: "04:15" } },
  { path: "/api/auth/sessions-cleanup-cron", schedule: { dailyAt: "04:30" } },
  { path: "/api/feedback/purge-cron", schedule: { dailyAt: "04:45" } },
  {
    path: "/api/comms/notes-consent-purge-cron",
    schedule: { dailyAt: "04:55" },
  },
  { path: "/api/momentum/compute", schedule: { dailyAt: "05:00" } },
  {
    path: "/api/etoro-connect/sync-cron",
    schedule: { dailyAt: "06:15" },
    onlyWhen: "ETORO_CONNECT_ENABLED",
  },
  {
    path: "/api/wealthapi-connect/sync-cron",
    schedule: { dailyAt: "06:30" },
    onlyWhen: "WEALTHAPI_ENABLED",
  },
  {
    path: "/api/ibkr-connect/sync-cron",
    schedule: { dailyAt: "06:45" },
    onlyWhen: "IBKR_CONNECT_ENABLED",
  },
  { path: "/api/watchlist/pulse-cron", schedule: { dailyAt: "07:00" } },
];

export const INTERNAL_CRON_TIME_ZONE = "Europe/Berlin";

/** The hosted jobs get at most five minutes, too. */
export const INTERNAL_CRON_JOB_TIMEOUT_MS = 5 * 60 * 1000;

export function isInternalCronEnabled(env: Env): boolean {
  return parseTriStateEnvFlag(env.INTERNAL_CRON_ENABLED) === true;
}

export type InternalCronSettings = {
  baseUrl: string;
  secret: string;
  timeZone: string;
  jobs: readonly InternalCronJob[];
  /** Jobs left out, with the switch that would turn each one on. */
  skipped: readonly { path: string; onlyWhen: string }[];
};

/** Same network namespace by default; a compose stack names its app service. */
function readBaseUrl(env: Env): string | null {
  const value = env.INTERNAL_CRON_BASE_URL?.trim();
  if (!value) return `http://127.0.0.1:${env.PORT?.trim() || "3003"}`;
  const url = URL.parse(value);
  return url && /^https?:$/.test(url.protocol) ? url.origin : null;
}

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** The settings, `off` when the switch is off, or one sentence on what to fix. */
export function readInternalCronSettings(
  env: Env,
): InternalCronSettings | { off: true } | { problem: string } {
  if (!isInternalCronEnabled(env)) return { off: true };
  const mode = resolveDeploymentModeFromEnv({
    deploymentMode: env.DEPLOYMENT_MODE,
    sovereignModeFlag: env.SOVEREIGN_MODE,
  });
  if (mode !== "sovereign") {
    return {
      problem:
        "DEPLOYMENT_MODE is not sovereign. The hosted service has its own scheduler.",
    };
  }
  const secret = env.CRON_SECRET;
  if (!secret) {
    return {
      problem: "CRON_SECRET is not set. Use the same value as the app.",
    };
  }

  const timeZone = env.TZ?.trim() || INTERNAL_CRON_TIME_ZONE;
  if (!isTimeZone(timeZone)) {
    return { problem: "TZ is not a time zone name such as Europe/Berlin." };
  }

  const baseUrl = readBaseUrl(env);
  if (!baseUrl) {
    return {
      problem:
        "INTERNAL_CRON_BASE_URL is not an address such as http://app:3003.",
    };
  }

  const jobs: InternalCronJob[] = [];
  const skipped: { path: string; onlyWhen: string }[] = [];
  for (const job of INTERNAL_CRON_JOBS) {
    if (job.onlyWhen && parseTriStateEnvFlag(env[job.onlyWhen]) !== true) {
      skipped.push({ path: job.path, onlyWhen: job.onlyWhen });
    } else {
      jobs.push(job);
    }
  }
  return {
    baseUrl,
    secret,
    timeZone,
    jobs,
    skipped,
  };
}

/**
 * Names the turn a job is in, or null before today's time. A job runs when
 * this changes, so a late tick still runs it, a daily job survives the hour
 * that summer time skips, and it does not run twice when the hour repeats.
 */
export function currentTurn(
  schedule: Schedule,
  now: Date,
  timeZone: string,
): string | null {
  if ("everyMinutes" in schedule) {
    const minute = Math.floor(now.getTime() / 60_000);
    return String(
      Math.floor(
        (minute - (schedule.offsetMinutes ?? 0)) / schedule.everyMinutes,
      ),
    );
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  if (`${part("hour")}:${part("minute")}` < schedule.dailyAt) return null;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export type InternalCronDeps = {
  fetch: typeof fetch;
  log: (message: string) => void;
};

/** True once the app answers its ready probe. */
export async function isAppReady(
  settings: InternalCronSettings,
  deps: Pick<InternalCronDeps, "fetch">,
): Promise<boolean> {
  try {
    const response = await deps.fetch(`${settings.baseUrl}/api/health/ready`, {
      signal: AbortSignal.timeout(10_000),
    });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

function describeError(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  if (error.name === "TimeoutError") return "no answer in time";
  const cause = error.cause;
  return cause instanceof Error && "code" in cause
    ? String(cause.code)
    : error.message;
}

/**
 * Call `tick` every few seconds. It starts the jobs whose turn has come and
 * returns at once; the promises it returns never reject.
 */
export function createInternalCronLoop(
  settings: InternalCronSettings,
  deps: InternalCronDeps,
  startedAt: Date,
): { tick: (now: Date) => Promise<void>[] } {
  const running = new Set<string>();
  const lastTurn = new Map<string, string | null>();
  for (const job of settings.jobs) {
    // A restart does not repeat what today already had.
    if (!job.runOnStart) {
      lastTurn.set(
        job.path,
        currentTurn(job.schedule, startedAt, settings.timeZone),
      );
    }
  }

  async function run(path: string): Promise<void> {
    running.add(path);
    const began = Date.now();
    const seconds = () => ((Date.now() - began) / 1000).toFixed(1);
    try {
      const response = await deps.fetch(`${settings.baseUrl}${path}`, {
        headers: { authorization: `Bearer ${settings.secret}` },
        // A redirect means the job did not run, for example to /login.
        redirect: "manual",
        signal: AbortSignal.timeout(INTERNAL_CRON_JOB_TIMEOUT_MS),
      });
      // Read to the end: the job is done when its answer is. Never logged.
      await response.arrayBuffer();
      deps.log(
        response.ok
          ? `${path} done in ${seconds()} s`
          : `${path} FAILED with status ${response.status} after ${seconds()} s`,
      );
    } catch (error) {
      deps.log(`${path} FAILED after ${seconds()} s: ${describeError(error)}`);
    } finally {
      running.delete(path);
    }
  }

  return {
    tick(now) {
      const started: Promise<void>[] = [];
      for (const job of settings.jobs) {
        const turn = currentTurn(job.schedule, now, settings.timeZone);
        if (turn === null || turn === lastTurn.get(job.path)) continue;
        lastTurn.set(job.path, turn);
        if (running.has(job.path)) {
          deps.log(`${job.path} is still running, so this turn is left out`);
          continue;
        }
        started.push(run(job.path));
      }
      return started;
    },
  };
}
