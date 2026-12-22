/**
 * One automatic retry after transient Neon/pg connection death.
 * Invalidates the dead pool via `onRetry` so the second attempt opens a fresh client.
 */

import { logger } from "@/lib/logger";

import { isRetriableDbConnectionError } from "./pool-config-shared";

export type DbConnectionRetryOptions = {
  /** Structured log label, e.g. withUserDb */
  label: string;
  /** Drop dead pool / clear caches before retry */
  onRetry?: () => void;
  /** Default 2 (one retry). Cap at 3 to avoid hammering Neon. */
  maxAttempts?: number;
};

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Run `op`; on retriable connection errors, call `onRetry` and try again once.
 * Non-connection failures are thrown immediately.
 */
export async function withDbConnectionRetry<T>(
  op: () => Promise<T>,
  options: DbConnectionRetryOptions,
): Promise<T> {
  const maxAttempts = Math.min(Math.max(options.maxAttempts ?? 2, 1), 3);
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await op();
    } catch (err) {
      lastError = err;
      if (!isRetriableDbConnectionError(err) || attempt >= maxAttempts) {
        throw err;
      }
      logger.warn("db.connection_retry", {
        label: options.label,
        attempt,
        maxAttempts,
        message: errorMessage(err),
      });
      try {
        options.onRetry?.();
      } catch (invalidateErr) {
        logger.warn("db.connection_retry.invalidate_failed", {
          label: options.label,
          message: errorMessage(invalidateErr),
        });
      }
    }
  }

  throw lastError;
}
