/**
 * Sentry cron monitor check-ins for route handlers.
 *
 * Server only: the browser and edge builds of `@sentry/nextjs` do not export
 * `captureCheckIn`, and `report-exception.ts` is also imported by client
 * components and the proxy. Keep this file out of those import graphs.
 */

import "server-only";

import * as Sentry from "@sentry/nextjs";

import type { SentryCronMonitorDefinition } from "@/lib/observability/sentry-cron-monitors-shared";
import { isSentryEnabled } from "@/lib/observability/sentry-options-shared";

const CRON_FLUSH_TIMEOUT_MS = 2000;

/**
 * Run a cron job inside a Sentry cron monitor: `in_progress` at start, then
 * `ok` or `error` with the duration. `isFailure` marks a handled partial
 * failure (the job returned, but some work failed) as `error`.
 *
 * The first check-in carries the monitor config, so Sentry creates the monitor
 * on its own. A Sentry outage never fails the job: every SDK call is guarded.
 * The final check-in is flushed because a Vercel function freezes right after
 * the response.
 */
export async function withSentryCronMonitor<T>(
  monitor: SentryCronMonitorDefinition,
  run: () => Promise<T>,
  options?: { isFailure?: (result: T) => boolean },
): Promise<T> {
  if (!isSentryEnabled()) return run();

  const startedAt = Date.now();
  let checkInId: string | undefined;
  try {
    checkInId = Sentry.captureCheckIn(
      { monitorSlug: monitor.slug, status: "in_progress" },
      monitor.config,
    );
  } catch {
    return run();
  }

  const finish = async (status: "ok" | "error"): Promise<void> => {
    try {
      Sentry.captureCheckIn(
        {
          checkInId,
          monitorSlug: monitor.slug,
          status,
          duration: (Date.now() - startedAt) / 1000,
        },
        monitor.config,
      );
      await Sentry.flush(CRON_FLUSH_TIMEOUT_MS);
    } catch {
      // Monitoring must not change the job outcome.
    }
  };

  try {
    const result = await run();
    await finish(options?.isFailure?.(result) ? "error" : "ok");
    return result;
  } catch (error) {
    await finish("error");
    throw error;
  }
}
