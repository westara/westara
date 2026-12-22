import { describe, expect, it } from "vitest";

import {
  countMarketFeedAttention,
  formatMarketPriceClock,
  formatMarketPriceRelative,
  summarizeMarketFreshness,
} from "@/lib/captain/pricing/market-freshness-shared";

const NOW = Date.parse("2026-07-06T14:35:00.000Z");

describe("summarizeMarketFreshness", () => {
  it("builds meta segments from newest price, FX, and feed issues", () => {
    const summary = summarizeMarketFreshness(
      [
        {
          priceUpdatedAt: "2026-07-06T12:30:00.000Z",
          priceFeedStatus: "live",
        },
        {
          priceUpdatedAt: "2026-07-06T14:32:00.000Z",
          priceFeedStatus: "stale",
        },
        {
          priceUpdatedAt: null,
          priceFeedStatus: "unresolved",
        },
        {
          priceUpdatedAt: null,
          priceFeedStatus: "na",
        },
      ],
      {
        fxAsOf: "2026-07-06T09:15:00.000Z",
        fxStale: true,
        now: NOW,
      },
    );

    expect(summary.priceClockLabel).toBeTruthy();
    expect(summary.needsFeedCount).toBe(2);
    expect(summary.metaSegments[0]).toMatch(/^Prices /);
    expect(summary.metaSegments.some((segment) => segment.includes("FX"))).toBe(
      true,
    );
    expect(
      summary.metaSegments.some((segment) => segment.includes("stale")),
    ).toBe(true);
    expect(summary.metaSegments.at(-1)).toBe("2 need feed");
    expect(summary.needsFeedMetaIndex).toBe(summary.metaSegments.length - 1);
    expect(summary.fxMetaIndex).toBe(1);
    expect(summary.fxCompactIndex).toBe(1);
    expect(summary.metaCompactSegments).toEqual([
      expect.stringMatching(/^Prices /),
      "FX stale",
      "2 need feed",
    ]);
    expect(summary.needsFeedCompactIndex).toBe(
      summary.metaCompactSegments.length - 1,
    );
    expect(summary.detailTitle).toContain("2 positions need feed");
  });

  it("omits FX segment when no FX timestamp is available", () => {
    const summary = summarizeMarketFreshness(
      [
        {
          priceUpdatedAt: "2026-07-06T14:32:00.000Z",
          priceFeedStatus: "live",
        },
      ],
      { now: NOW },
    );

    expect(summary.fxLabel).toBeNull();
    expect(summary.fxMetaIndex).toBeNull();
    expect(summary.metaSegments).toEqual([expect.stringMatching(/^Prices /)]);
    expect(summary.metaCompactSegments).toEqual([
      expect.stringMatching(/^Prices /),
    ]);
  });

  it("shows a bare FX segment when pairs exist without a timestamp", () => {
    const summary = summarizeMarketFreshness(
      [
        {
          priceUpdatedAt: "2026-07-06T14:32:00.000Z",
          priceFeedStatus: "live",
        },
      ],
      { now: NOW, hasFxPairs: true },
    );

    expect(summary.fxLabel).toBeNull();
    expect(summary.fxMetaIndex).toBe(1);
    expect(summary.metaSegments[1]).toBe("FX");
    expect(summary.fxCompactIndex).toBeNull();
  });
});

describe("countMarketFeedAttention", () => {
  it("counts stale and unresolved rows only", () => {
    expect(
      countMarketFeedAttention([
        { priceUpdatedAt: null, priceFeedStatus: "live" },
        { priceUpdatedAt: null, priceFeedStatus: "delayed" },
        { priceUpdatedAt: null, priceFeedStatus: "stale" },
        { priceUpdatedAt: null, priceFeedStatus: "unresolved" },
        { priceUpdatedAt: null, priceFeedStatus: "na" },
      ]),
    ).toBe(2);
  });
});

describe("formatMarketPriceRelative", () => {
  it("formats sub-hour deltas as minutes", () => {
    expect(formatMarketPriceRelative("2026-07-06T14:33:00.000Z", NOW)).toBe(
      "2m ago",
    );
  });

  it("formats very recent updates as just now", () => {
    expect(formatMarketPriceRelative("2026-07-06T14:34:50.000Z", NOW)).toBe(
      "just now",
    );
  });
});

describe("formatMarketPriceClock", () => {
  it("formats a clock label in de-DE locale", () => {
    expect(formatMarketPriceClock("2026-07-06T14:32:00.000Z")).toMatch(
      /\d{1,2}:\d{2}/,
    );
  });
});
