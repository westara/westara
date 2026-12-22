/** Per-token bucket: 30/minute sustained, 10 extra as a short burst. */
export const TRADINGVIEW_TOKEN_LIMIT = 30;
export const TRADINGVIEW_TOKEN_BURST = 10;
export const TRADINGVIEW_RATE_WINDOW_MS = 60_000;

/** Stops a single address from pinning the token lookup. */
export const TRADINGVIEW_IP_LIMIT = 120;
export const TRADINGVIEW_IP_BURST = 20;

export type TradingViewRateDecision =
  | { ok: true }
  | { ok: false; retryAfterSec: number };

export type TradingViewRateLimiter = {
  consume: (
    key: string,
    limit?: number,
    burst?: number,
    windowMs?: number,
  ) => TradingViewRateDecision | Promise<TradingViewRateDecision>;
};

/**
 * Fixed window shared by every server process. Capacity is the steady limit
 * plus the burst. The in-memory bucket stays for tests and for the lookup
 * IP cap, which is process-local on purpose.
 */
export function nextTradingViewFixedWindow(input: {
  count: number;
  startedAtMs: number | null;
  nowMs: number;
  capacity: number;
  windowMs: number;
}): {
  count: number;
  startedAtMs: number;
  ok: boolean;
  retryAfterSec: number;
} {
  const fresh =
    input.startedAtMs == null ||
    input.nowMs - input.startedAtMs >= input.windowMs;
  const startedAtMs = fresh ? input.nowMs : (input.startedAtMs ?? input.nowMs);
  const count = fresh ? 1 : input.count + 1;
  if (count <= input.capacity) {
    return { count, startedAtMs, ok: true, retryAfterSec: 0 };
  }
  const retryAfterSec = Math.max(
    1,
    Math.ceil((startedAtMs + input.windowMs - input.nowMs) / 1000),
  );
  return { count, startedAtMs, ok: false, retryAfterSec };
}

type Bucket = { tokens: number; updatedAt: number };

export function createTradingViewRateLimiter(options?: {
  now?: () => number;
}): TradingViewRateLimiter & { reset: () => void } {
  const now = options?.now ?? Date.now;
  const buckets = new Map<string, Bucket>();

  function consume(
    key: string,
    limit = TRADINGVIEW_TOKEN_LIMIT,
    burst = TRADINGVIEW_TOKEN_BURST,
    windowMs = TRADINGVIEW_RATE_WINDOW_MS,
  ): TradingViewRateDecision {
    const capacity = limit + burst;
    const ratePerMs = limit / windowMs;
    const time = now();
    if (buckets.size > 5_000) {
      const cutoff = time - windowMs * 2;
      for (const [bucketKey, bucket] of buckets) {
        if (bucket.updatedAt < cutoff) buckets.delete(bucketKey);
      }
    }
    const current = buckets.get(key) ?? { tokens: capacity, updatedAt: time };
    const elapsed = Math.max(0, time - current.updatedAt);
    const filled = Math.min(capacity, current.tokens + elapsed * ratePerMs);
    if (filled < 1) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((1 - filled) / ratePerMs / 1000),
      );
      buckets.set(key, { tokens: filled, updatedAt: time });
      return { ok: false, retryAfterSec };
    }
    buckets.set(key, { tokens: filled - 1, updatedAt: time });
    return { ok: true };
  }

  return {
    consume,
    reset() {
      buckets.clear();
    },
  };
}

let singleton: ReturnType<typeof createTradingViewRateLimiter> | null = null;

export function tradingViewWebhookLimiter(): TradingViewRateLimiter {
  singleton ??= createTradingViewRateLimiter();
  return singleton;
}

export function resetTradingViewWebhookLimiterForTests(): void {
  singleton?.reset();
  singleton = null;
}
