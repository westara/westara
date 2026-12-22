import { describe, expect, it } from "vitest";

import {
  createTradingViewRateLimiter,
  nextTradingViewFixedWindow,
  TRADINGVIEW_RATE_WINDOW_MS,
  TRADINGVIEW_TOKEN_BURST,
  TRADINGVIEW_TOKEN_LIMIT,
} from "@/lib/captain/tradingview/tradingview-rate-limit-shared";

describe("TradingView webhook rate limit", () => {
  it("allows the steady limit and the burst, then asks the caller to wait", async () => {
    const limiter = createTradingViewRateLimiter({
      now: () => 1_700_000_000_000,
    });
    for (let count = 0; count < TRADINGVIEW_TOKEN_LIMIT; count += 1) {
      expect((await limiter.consume("token:a")).ok).toBe(true);
    }
    for (let count = 0; count < TRADINGVIEW_TOKEN_BURST; count += 1) {
      expect((await limiter.consume("token:a")).ok).toBe(true);
    }
    const blocked = await limiter.consume("token:a");
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.retryAfterSec).toBeGreaterThan(0);
    expect((await limiter.consume("token:b")).ok).toBe(true);
  });

  it("shares one fixed window across callers", () => {
    const capacity = TRADINGVIEW_TOKEN_LIMIT + TRADINGVIEW_TOKEN_BURST;
    const nowMs = 1_700_000_000_000;
    let count = 0;
    let startedAtMs: number | null = null;
    for (let step = 0; step < capacity; step += 1) {
      const next = nextTradingViewFixedWindow({
        count,
        startedAtMs,
        nowMs,
        capacity,
        windowMs: TRADINGVIEW_RATE_WINDOW_MS,
      });
      expect(next.ok).toBe(true);
      count = next.count;
      startedAtMs = next.startedAtMs;
    }
    const blocked = nextTradingViewFixedWindow({
      count,
      startedAtMs,
      nowMs,
      capacity,
      windowMs: TRADINGVIEW_RATE_WINDOW_MS,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
    const reset = nextTradingViewFixedWindow({
      count: blocked.count,
      startedAtMs: blocked.startedAtMs,
      nowMs: nowMs + TRADINGVIEW_RATE_WINDOW_MS,
      capacity,
      windowMs: TRADINGVIEW_RATE_WINDOW_MS,
    });
    expect(reset.ok).toBe(true);
    expect(reset.count).toBe(1);
  });
});
