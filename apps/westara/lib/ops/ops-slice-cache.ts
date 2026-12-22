/**
 * Best-effort in-process cache + in-flight coalesce (per serverless instance).
 * Same shape as infra-health / xAI billing caches.
 */

export function createOpsSliceCache<T>(ttlMs: number) {
  let cached: { at: number; value: T } | null = null;
  let inFlight: Promise<T> | null = null;

  return {
    async get(
      load: () => Promise<T>,
      options?: { forceRefresh?: boolean },
    ): Promise<T> {
      const force = Boolean(options?.forceRefresh);
      if (!force && cached && Date.now() - cached.at < ttlMs) {
        return cached.value;
      }
      if (!force && inFlight) return inFlight;

      const run = load()
        .then((value) => {
          cached = { at: Date.now(), value };
          return value;
        })
        .finally(() => {
          inFlight = null;
        });

      if (!force) inFlight = run;
      return run;
    },
    clear() {
      cached = null;
      inFlight = null;
    },
  };
}
