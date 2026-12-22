import { afterEach, describe, expect, it, vi } from "vitest";

import {
  CRYPTO_PRICE_TTL_MS,
  isPriceCacheFresh,
  isPriceCacheFreshForRefresh,
  isPriceMarkWithinAttention,
  PRICE_MARK_ATTENTION_MS,
  PRICE_REFRESH_CRON_MS,
  PRICE_REFRESH_SKIP_TTL_MS,
  priceMarkStaleAfterMs,
  resolvePriceMarkAgeBand,
  STOCK_PRICE_TTL_MS,
} from "@/lib/captain/pricing/price-ttl-shared";

describe("price-ttl-shared", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("aligns stock and crypto cache TTLs with the 30m refresh cron", () => {
    expect(PRICE_REFRESH_CRON_MS).toBe(30 * 60 * 1000);
    expect(PRICE_REFRESH_SKIP_TTL_MS).toBe(
      PRICE_REFRESH_CRON_MS - 5 * 60 * 1000,
    );
    expect(PRICE_REFRESH_SKIP_TTL_MS).toBe(25 * 60 * 1000);
    expect(STOCK_PRICE_TTL_MS).toBe(PRICE_REFRESH_CRON_MS);
    expect(CRYPTO_PRICE_TTL_MS).toBe(PRICE_REFRESH_CRON_MS);
    expect(PRICE_MARK_ATTENTION_MS).toBe(30 * 60 * 1000);
  });

  it("refetches a mark written at T+40s when the next tick checks at T+30m10s", () => {
    const tick = Date.parse("2026-07-06T14:00:00.000Z");
    const writtenAt = new Date(tick + 40_000);
    const checkedAt = tick + 30 * 60_000 + 10_000;

    expect(isPriceCacheFreshForRefresh(writtenAt, checkedAt)).toBe(false);
    expect(isPriceCacheFresh(writtenAt, "us_equity", checkedAt)).toBe(true);
    expect(isPriceCacheFresh(writtenAt, "bitcoin", checkedAt)).toBe(true);
  });

  it("refreshes a row that is 29m30s old at a cron tick", () => {
    const now = Date.parse("2026-07-06T14:30:00.000Z");
    const fetchedAt = new Date(now - (29 * 60_000 + 30_000));

    expect(isPriceCacheFreshForRefresh(fetchedAt, now)).toBe(false);
    expect(isPriceCacheFresh(fetchedAt, "etf", now)).toBe(true);
  });

  it("skips a refresh when the row is 24m old", () => {
    const now = Date.parse("2026-07-06T14:30:00.000Z");
    const fetchedAt = new Date(now - 24 * 60_000);

    expect(isPriceCacheFreshForRefresh(fetchedAt, now)).toBe(true);
    expect(isPriceCacheFresh(fetchedAt, "us_equity", now)).toBe(true);
  });

  it("treats bitcoin cache fresh for a full cron interval", () => {
    vi.useFakeTimers();
    const now = new Date("2026-07-06T14:30:00.000Z");
    vi.setSystemTime(now);
    const fetchedAt = new Date(now.getTime() - 30 * 60 * 1000);

    expect(isPriceCacheFresh(fetchedAt, "bitcoin")).toBe(true);
    expect(isPriceCacheFresh(fetchedAt, "us_equity")).toBe(true);
  });

  it("expires cache after the cron TTL", () => {
    vi.useFakeTimers();
    const now = new Date("2026-07-06T14:30:00.000Z");
    vi.setSystemTime(now);
    const fetchedAt = new Date(now.getTime() - 30 * 60 * 1000 - 1);

    expect(isPriceCacheFresh(fetchedAt, "bitcoin")).toBe(false);
    expect(isPriceCacheFresh(fetchedAt, "etf")).toBe(false);
  });

  it("keeps a 20m mark inside the attention window and a 40m mark outside", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-06T14:30:00.000Z"));
    const mid = new Date("2026-07-06T14:10:00.000Z"); // 20m ago
    const old = new Date("2026-07-06T13:50:00.000Z"); // 40m ago

    expect(isPriceMarkWithinAttention(mid)).toBe(true);
    expect(isPriceMarkWithinAttention(old)).toBe(false);
  });

  it("classifies age bands for bitcoin and equities the same way", () => {
    vi.useFakeTimers();
    const now = new Date("2026-07-06T14:30:00.000Z");
    vi.setSystemTime(now);

    expect(
      resolvePriceMarkAgeBand(
        new Date(now.getTime() - 5 * 60_000).toISOString(),
        "bitcoin",
      ),
    ).toBe("live");

    expect(
      resolvePriceMarkAgeBand(
        new Date(now.getTime() - 31 * 60_000).toISOString(),
        "bitcoin",
      ),
    ).toBe("delayed");

    expect(
      resolvePriceMarkAgeBand(
        new Date(now.getTime() - 40 * 60_000).toISOString(),
        "bitcoin",
      ),
    ).toBe("stale");

    expect(
      resolvePriceMarkAgeBand(
        new Date(now.getTime() - 31 * 60_000).toISOString(),
        "us_equity",
      ),
    ).toBe("delayed");

    expect(resolvePriceMarkAgeBand(null, "bitcoin")).toBe("stale");
  });

  it("uses 35 min stale at 12:00 UTC and 200 min at 23:30 UTC", () => {
    const day = Date.parse("2026-07-06T12:00:00.000Z");
    const night = Date.parse("2026-07-06T23:30:00.000Z");
    expect(priceMarkStaleAfterMs(day)).toBe(35 * 60_000);
    expect(priceMarkStaleAfterMs(night)).toBe(200 * 60_000);
  });

  it("classifies day boundaries at 12:00 UTC", () => {
    const now = Date.parse("2026-07-06T12:00:00.000Z");
    const band = (ageMs: number) =>
      resolvePriceMarkAgeBand(
        new Date(now - ageMs).toISOString(),
        "us_equity",
        now,
      );

    expect(band(29 * 60_000)).toBe("live");
    expect(band(30 * 60_000)).toBe("live");
    expect(band(30 * 60_000 + 1)).toBe("delayed");
    expect(band(31 * 60_000)).toBe("delayed");
    expect(band(35 * 60_000)).toBe("delayed");
    expect(band(36 * 60_000)).toBe("stale");
  });

  it("classifies night boundaries at 23:30 UTC", () => {
    const now = Date.parse("2026-07-06T23:30:00.000Z");
    const band = (minutes: number) =>
      resolvePriceMarkAgeBand(
        new Date(now - minutes * 60_000).toISOString(),
        "bitcoin",
        now,
      );

    expect(band(31)).toBe("delayed");
    expect(band(199)).toBe("delayed");
    expect(band(201)).toBe("stale");
  });
});
