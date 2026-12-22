/**
 * Silent Holen pull gate — TTL only after a finished attempt,
 * remotes on the same login wait on one in-flight pull.
 */

import type { AggregationRemoteRefresh } from "@/lib/captain/account-aggregation/account-aggregation-shared";

export type SilentRefreshAttempt = {
  result: AggregationRemoteRefresh;
  /** Cache completed / SCA / failed — never a timeout or throw. */
  cache: boolean;
};

export function createSilentRefreshGate(ttlMs: number) {
  const cached = new Map<
    string,
    { at: number; result: AggregationRemoteRefresh }
  >();
  const inflight = new Map<string, Promise<AggregationRemoteRefresh>>();

  return {
    run(
      key: string,
      now: number,
      attempt: () => Promise<SilentRefreshAttempt>,
    ): Promise<AggregationRemoteRefresh> {
      const hit = cached.get(key);
      if (hit && now - hit.at < ttlMs) return Promise.resolve(hit.result);
      const pending = inflight.get(key);
      if (pending) return pending;
      const work = (async () => {
        try {
          const { result, cache } = await attempt();
          if (cache) cached.set(key, { at: Date.now(), result });
          return result;
        } finally {
          inflight.delete(key);
        }
      })();
      inflight.set(key, work);
      return work;
    },
  };
}
