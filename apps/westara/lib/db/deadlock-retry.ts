function isPostgresDeadlock(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current != null; depth++) {
    if (
      typeof current === "object" &&
      "code" in current &&
      (current as { code: unknown }).code === "40P01"
    ) {
      return true;
    }
    current =
      typeof current === "object" && "cause" in current
        ? (current as { cause: unknown }).cause
        : null;
  }
  return false;
}

function retryDelayMs(attempt: number): number {
  return 40 * attempt;
}

/** Retry transient Postgres deadlocks (40P01) on concurrent holdings updates. */
export async function withDeadlockRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 4,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isPostgresDeadlock(error) || attempt === maxAttempts) {
        throw error;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, retryDelayMs(attempt)),
      );
    }
  }
  throw lastError;
}
