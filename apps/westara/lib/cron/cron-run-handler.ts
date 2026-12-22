import "server-only";

import { notifyCronFailure } from "@/lib/cron/cron-failure-alert";
import { recordCronRun } from "@/lib/cron/cron-run-audit";
import {
  isSkippedCronNoOp,
  sanitizeCronError,
} from "@/lib/cron/cron-run-audit-shared";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

export type RunCronJobInput<T> = {
  cronPath: string;
  handler: () => Promise<T>;
  metadata: (result: T) => Record<string, unknown>;
};

/** Runs a cron handler and records success or failure in audit_log. */
export async function runCronJob<T>(input: RunCronJobInput<T>): Promise<T> {
  const startedAt = Date.now();
  try {
    const result = await input.handler();
    const durationMs = Date.now() - startedAt;
    const metadata = input.metadata(result);
    if (isSkippedCronNoOp(metadata, result)) {
      logger.info("cron.skipped", {
        cronPath: input.cronPath,
        durationMs,
        ...metadata,
      });
      return result;
    }
    await recordCronRun({
      cronPath: input.cronPath,
      durationMs,
      metadata,
    });
    return result;
  } catch (error) {
    const durationMs = Date.now() - startedAt;
    const sanitizedError = sanitizeCronError(error);
    await recordCronRun({
      cronPath: input.cronPath,
      ok: false,
      durationMs,
      metadata: {
        error: sanitizedError,
      },
    });
    await notifyCronFailure({
      cronPath: input.cronPath,
      error: sanitizedError,
      durationMs,
    });
    // Report here (before rethrow) so Sentry sees handled outer catch paths too.
    reportException(error, {
      route: input.cronPath,
      tags: {
        event: "cron.failed",
        cronPath: input.cronPath,
      },
      extras: { durationMs, sanitizedError },
    });
    throw error;
  }
}
