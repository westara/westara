/**
 * Short retry for Postgres statement_timeout (57014) on one statement.
 * Connection retries stay in connection-retry.ts and do not treat 57014 as retriable.
 */

import { logger } from "@/lib/logger";

import {
  isStatementTimeoutError,
  statementTimeoutLogFields,
} from "./pool-config-shared";

const DEFAULT_ATTEMPTS = 3;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export type StatementTimeoutRetryOptions = {
  /** Structured log label, e.g. budget.rollup.update */
  label: string;
  /** Total attempts including the first. Capped at 3. */
  maxAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
};

/**
 * Run `op`. On 57014, wait briefly and try again.
 * Any other error is thrown immediately.
 */
export async function withStatementTimeoutRetry<T>(
  op: () => Promise<T>,
  options: StatementTimeoutRetryOptions,
): Promise<T> {
  const maxAttempts = Math.min(
    Math.max(options.maxAttempts ?? DEFAULT_ATTEMPTS, 1),
    3,
  );
  const sleep = options.sleep ?? defaultSleep;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await op();
    } catch (err) {
      lastError = err;
      if (!isStatementTimeoutError(err) || attempt >= maxAttempts) {
        throw err;
      }
      const fields = statementTimeoutLogFields(err);
      logger.warn("budget.rollup.statement_timeout", {
        label: options.label,
        attempt,
        code: fields.code,
        message: fields.message,
      });
      await sleep(40 * attempt);
    }
  }

  throw lastError;
}
