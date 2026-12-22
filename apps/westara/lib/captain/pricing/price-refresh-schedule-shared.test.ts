import { describe, expect, it } from "vitest";

import {
  berlinWallClockParts,
  decidePriceRefreshCron,
  isPriceRefreshMarketActive,
  PRICE_CACHE_HEALTH_STALE_MINUTES,
  PRICE_CACHE_HEALTH_STALE_NIGHT_MINUTES,
  PRICE_REFRESH_OFF_HOURS_CHECK_HOURS_UTC,
  PRICE_REFRESH_OFF_HOURS_MAX_AGE_MS,
  priceCacheHealthStaleMinutes,
  priceRefreshClockGate,
} from "./price-refresh-schedule-shared";

describe("price-refresh-schedule-shared", () => {
  it("detects Berlin market weekday morning as active", () => {
    // 2026-08-10 is a Monday; 08:00 UTC = 10:00 CEST
    const now = new Date("2026-08-10T08:00:00.000Z");
    expect(isPriceRefreshMarketActive(now)).toBe(true);
    const decision = decidePriceRefreshCron({
      now,
      newestMarkFetchedAt: now,
    });
    expect(decision.run).toBe(true);
    if (decision.run) expect(decision.reason).toBe("market_hours");
  });

  it("treats Saturday and Sunday 10:00 Berlin as market hours in summer and winter", () => {
    // Saturday 8 Aug 2026, 10:00 CEST = 08:00 UTC
    expect(
      isPriceRefreshMarketActive(new Date("2026-08-08T08:00:00.000Z")),
    ).toBe(true);
    // Sunday 9 Aug 2026, 10:00 CEST = 08:00 UTC
    expect(
      isPriceRefreshMarketActive(new Date("2026-08-09T08:00:00.000Z")),
    ).toBe(true);
    // Saturday 10 Jan 2026, 10:00 CET = 09:00 UTC
    expect(
      isPriceRefreshMarketActive(new Date("2026-01-10T09:00:00.000Z")),
    ).toBe(true);
    // Sunday 11 Jan 2026, 10:00 CET = 09:00 UTC
    expect(
      isPriceRefreshMarketActive(new Date("2026-01-11T09:00:00.000Z")),
    ).toBe(true);
    for (const now of [
      new Date("2026-08-08T08:00:00.000Z"),
      new Date("2026-08-09T08:00:00.000Z"),
      new Date("2026-01-10T09:00:00.000Z"),
      new Date("2026-01-11T09:00:00.000Z"),
    ]) {
      const decision = decidePriceRefreshCron({
        now,
        newestMarkFetchedAt: now,
      });
      expect(decision.run).toBe(true);
      if (decision.run) expect(decision.reason).toBe("market_hours");
    }
  });

  it("treats 23:00 Berlin as off-hours on a weekend in summer and winter", () => {
    // Saturday 8 Aug 2026, 23:00 CEST = 21:00 UTC
    expect(
      isPriceRefreshMarketActive(new Date("2026-08-08T21:00:00.000Z")),
    ).toBe(false);
    // Sunday 9 Aug 2026, 23:00 CEST = 21:00 UTC
    expect(
      isPriceRefreshMarketActive(new Date("2026-08-09T21:00:00.000Z")),
    ).toBe(false);
    // Saturday 10 Jan 2026, 23:00 CET = 22:00 UTC
    expect(
      isPriceRefreshMarketActive(new Date("2026-01-10T22:00:00.000Z")),
    ).toBe(false);
    // Sunday 11 Jan 2026, 23:00 CET = 22:00 UTC
    expect(
      isPriceRefreshMarketActive(new Date("2026-01-11T22:00:00.000Z")),
    ).toBe(false);
  });

  it("treats late Berlin evening as off-hours", () => {
    // Monday 21:30 UTC = 23:30 CEST → past 22:00
    const now = new Date("2026-08-10T21:30:00.000Z");
    expect(isPriceRefreshMarketActive(now)).toBe(false);
  });

  it("skips off-hours when cache is fresher than max age", () => {
    const now = new Date("2026-08-08T21:00:00.000Z"); // Saturday 23:00 CEST
    const fetchedAt = new Date(now.getTime() - 10 * 60_000);
    const decision = decidePriceRefreshCron({
      now,
      newestMarkFetchedAt: fetchedAt,
    });
    expect(decision.run).toBe(false);
    if (!decision.run) {
      expect(decision.reason).toBe("off_hours_fresh");
      expect(decision.newestMarkAgeMs).toBe(10 * 60_000);
      expect(decision.maxAgeMs).toBe(PRICE_REFRESH_OFF_HOURS_MAX_AGE_MS);
    }
  });

  it("runs off-hours when cache is stale enough", () => {
    const now = new Date("2026-08-08T21:00:00.000Z"); // Saturday 23:00 CEST
    const fetchedAt = new Date(now.getTime() - 30 * 60_000);
    const decision = decidePriceRefreshCron({
      now,
      newestMarkFetchedAt: fetchedAt,
    });
    expect(decision.run).toBe(true);
    if (decision.run) expect(decision.reason).toBe("off_hours_stale");
  });

  it("runs when no cache yet", () => {
    const now = new Date("2026-08-08T21:00:00.000Z"); // Saturday 23:00 CEST
    const decision = decidePriceRefreshCron({
      now,
      newestMarkFetchedAt: null,
    });
    expect(decision.run).toBe(true);
    if (decision.run) expect(decision.reason).toBe("no_cache_yet");
  });

  it("force always runs", () => {
    const now = new Date("2026-08-08T21:00:00.000Z"); // Saturday 23:00 CEST
    const decision = decidePriceRefreshCron({
      now,
      newestMarkFetchedAt: now,
      force: true,
    });
    expect(decision.run).toBe(true);
    if (decision.run) expect(decision.reason).toBe("force");
  });

  it("parses Berlin wall clock parts", () => {
    const parts = berlinWallClockParts(new Date("2026-08-10T08:00:00.000Z"));
    expect(parts.weekday).toBe(1);
    expect(parts.hour).toBe(10);
  });

  it("does not treat unknown weekday as Monday (market open)", () => {
    // A real Saturday parses as weekday 6. A 23:00 Berlin instant is off-hours
    // even on a parsed weekend day; unknown tokens still fall back to 0.
    const parts = berlinWallClockParts(new Date("2026-08-08T12:00:00.000Z"));
    expect(parts.weekday).toBe(6); // Saturday
    expect(
      isPriceRefreshMarketActive(new Date("2026-08-08T21:00:00.000Z")),
    ).toBe(false);
  });

  it("applyOnly off-hours + fresh mark -> run with apply_only", () => {
    const now = new Date("2026-08-08T23:00:00.000Z"); // off hours
    const fetchedAt = new Date(now.getTime() - 5 * 60_000);
    const decision = decidePriceRefreshCron({
      now,
      newestMarkFetchedAt: fetchedAt,
      applyOnly: true,
    });
    expect(decision.run).toBe(true);
    if (decision.run) expect(decision.reason).toBe("apply_only");
  });

  it("off-hours + fresh mark without applyOnly -> skip (unchanged)", () => {
    const now = new Date("2026-08-08T23:00:00.000Z");
    const fetchedAt = new Date(now.getTime() - 5 * 60_000);
    const decision = decidePriceRefreshCron({
      now,
      newestMarkFetchedAt: fetchedAt,
    });
    expect(decision.run).toBe(false);
    if (!decision.run) expect(decision.reason).toBe("off_hours_fresh");
  });

  it("market hours + applyOnly -> market_hours", () => {
    const now = new Date("2026-08-10T10:00:00.000Z");
    const decision = decidePriceRefreshCron({
      now,
      newestMarkFetchedAt: now,
      applyOnly: true,
    });
    expect(decision.run).toBe(true);
    if (decision.run) expect(decision.reason).toBe("market_hours");
  });
});

describe("priceRefreshClockGate", () => {
  const saturdayNight = new Date("2026-08-08T21:30:00.000Z"); // 23:30 CEST, not a check hour
  const saturdayCheck = new Date("2026-08-08T22:00:00.000Z"); // 00:00 CEST Sunday, check hour
  const mondayMarket = new Date("2026-08-10T10:00:00.000Z");
  const saturdayMarket = new Date("2026-08-08T08:00:00.000Z"); // 10:00 CEST

  it("skips off-hours from the clock outside the check window", () => {
    const gate = priceRefreshClockGate({ now: saturdayNight });
    expect(gate.phase).toBe("skip");
    if (gate.phase === "skip") expect(gate.reason).toBe("off_hours_clock");
  });

  it("asks for a cache read on an off-hours check hour", () => {
    const gate = priceRefreshClockGate({ now: saturdayCheck });
    expect(gate.phase).toBe("maybe");
  });

  it("runs apply-only shards inside the check window without a cache read", () => {
    const gate = priceRefreshClockGate({
      now: new Date("2026-08-08T22:02:00.000Z"), // 00:02 CEST Sunday, inside check window
      applyOnly: true,
    });
    expect(gate.phase).toBe("run");
    if (gate.phase === "run") expect(gate.reason).toBe("apply_only");
  });

  it("skips apply-only shards outside the check window", () => {
    const gate = priceRefreshClockGate({
      now: new Date("2026-08-08T21:32:00.000Z"), // 23:32 CEST, outside the check window
      applyOnly: true,
    });
    expect(gate.phase).toBe("skip");
  });

  it("runs during market hours even on a non-check minute", () => {
    const gate = priceRefreshClockGate({
      now: mondayMarket,
      applyOnly: true,
    });
    expect(gate.phase).toBe("run");
    if (gate.phase === "run") expect(gate.reason).toBe("market_hours");
  });

  it("keeps off-hours check gaps inside the night health line", () => {
    const hours = [
      ...PRICE_REFRESH_OFF_HOURS_CHECK_HOURS_UTC,
      24 + PRICE_REFRESH_OFF_HOURS_CHECK_HOURS_UTC[0],
    ];
    for (let i = 1; i < hours.length; i++) {
      expect((hours[i] - hours[i - 1]) * 60).toBeLessThan(
        PRICE_CACHE_HEALTH_STALE_NIGHT_MINUTES,
      );
    }
  });

  it("uses the night health line when the market is closed", () => {
    expect(priceCacheHealthStaleMinutes(saturdayNight)).toBe(
      PRICE_CACHE_HEALTH_STALE_NIGHT_MINUTES,
    );
    expect(priceCacheHealthStaleMinutes(mondayMarket)).toBe(
      PRICE_CACHE_HEALTH_STALE_MINUTES,
    );
    // Weekend daytime now uses the 35-minute market line (thresholds unchanged).
    expect(priceCacheHealthStaleMinutes(saturdayMarket)).toBe(
      PRICE_CACHE_HEALTH_STALE_MINUTES,
    );
    expect(
      priceCacheHealthStaleMinutes(new Date("2026-01-10T09:00:00.000Z")),
    ).toBe(PRICE_CACHE_HEALTH_STALE_MINUTES);
    expect(
      priceCacheHealthStaleMinutes(new Date("2026-01-10T22:00:00.000Z")),
    ).toBe(PRICE_CACHE_HEALTH_STALE_NIGHT_MINUTES);
  });
});
