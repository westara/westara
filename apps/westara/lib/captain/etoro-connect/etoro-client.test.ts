import { afterEach, describe, expect, it, vi } from "vitest";

import {
  type EtoroHttpError,
  etoroRateLimitSleepMs,
  fetchEtoroMe,
} from "@/lib/captain/etoro-connect/etoro-client";

describe("etoroRateLimitSleepMs", () => {
  it("sleeps when the retry fits before the deadline", () => {
    expect(
      etoroRateLimitSleepMs({
        retryAfterMs: 5_000,
        nowMs: 0,
        deadlineMs: 20_000,
      }),
    ).toBe(5_000);
  });

  it("refuses to sleep past the deadline", () => {
    expect(
      etoroRateLimitSleepMs({
        retryAfterMs: 30_000,
        nowMs: 0,
        deadlineMs: 20_000,
      }),
    ).toBeNull();
  });

  it("caps sleeps without a deadline", () => {
    expect(
      etoroRateLimitSleepMs({ retryAfterMs: 60_000, nowMs: 0 }),
    ).toBeNull();
    expect(etoroRateLimitSleepMs({ retryAfterMs: 0, nowMs: 0 })).toBe(1_000);
  });
});

describe("etoroGet 429 handling", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws ETORO_HTTP_429 immediately when Retry-After exceeds the deadline", async () => {
    const retryAt = new Date(Date.now() + 120_000).toUTCString();
    const fetchMock = vi.fn(
      async () =>
        new Response("", { status: 429, headers: { "retry-after": retryAt } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const err = (await fetchEtoroMe({
      apiKey: "k-deadline",
      userKey: "u",
      deadlineMs: Date.now() + 10_000,
    }).catch((e: unknown) => e)) as EtoroHttpError;
    expect(err.code).toBe("ETORO_HTTP_429");
    expect(err.retryAfterSec).toBeGreaterThan(100);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps a fetch timeout to ETORO_HTTP_504", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("timed out", "TimeoutError");
      }),
    );
    const err = (await fetchEtoroMe({
      apiKey: "k-timeout",
      userKey: "u",
    }).catch((e: unknown) => e)) as EtoroHttpError;
    expect(err.code).toBe("ETORO_HTTP_504");
  });
});
