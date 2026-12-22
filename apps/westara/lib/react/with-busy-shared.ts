export type WithBusyOptions = {
  /**
   * When false after `work` settles, leave the busy flag true.
   * Use for generation guards (e.g. ignore stale opens of a sheet).
   * Defaults to always clear.
   */
  shouldClear?: () => boolean;
};

/**
 * Run an async unit of work while a busy/loading flag is true.
 *
 * Prefer this over `try { … } finally { setBusy(false) }` inside React
 * components and hooks: React Compiler cannot lower `try`/`finally` (BuildHIR),
 * so those functions bail out of auto-memoization. The finalizer lives here in a
 * plain module the compiler does not treat as a component.
 *
 * Returns the value of `work` so callers can avoid outer-variable assignment
 * (TypeScript does not track mutations inside nested async callbacks).
 */
export async function withBusy<T>(
  setBusy: (busy: boolean) => void,
  work: () => Promise<T>,
  options?: WithBusyOptions,
): Promise<T> {
  setBusy(true);
  try {
    return await work();
  } finally {
    if (options?.shouldClear?.() ?? true) {
      setBusy(false);
    }
  }
}

/**
 * Same as {@link withBusy}, but the busy flag is a string key (or null when idle).
 * Typical for per-row actions: `busyId === connection.id`.
 */
export async function withBusyKey<T>(
  setBusyKey: (key: string | null) => void,
  key: string,
  work: () => Promise<T>,
  options?: WithBusyOptions,
): Promise<T> {
  return withBusy(
    (busy) => {
      setBusyKey(busy ? key : null);
    },
    work,
    options,
  );
}

/**
 * Concurrent per-row busy: add `key` for the duration of `work`.
 * Use when two rows can be in flight (single-slot {@link withBusyKey} would
 * clear the earlier key).
 */
export async function withBusySet<T>(
  setBusyKeys: (update: (prev: ReadonlySet<string>) => Set<string>) => void,
  key: string,
  work: () => Promise<T>,
  options?: WithBusyOptions,
): Promise<T> {
  setBusyKeys((prev) => {
    const next = new Set(prev);
    next.add(key);
    return next;
  });
  try {
    return await work();
  } finally {
    if (options?.shouldClear?.() ?? true) {
      setBusyKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  }
}
