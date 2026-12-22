import { describe, expect, it } from "vitest";

import {
  buildPriceMarkPresentation,
  priceMarkCompactLine,
  priceMarkStatusTone,
} from "@/lib/captain/pricing/price-mark-freshness-shared";

const labels = {
  lastMarkedRelative: (time: string) => time,
  lastMarkedClock: (time: string) => time,
  lastMarkedRelativeClock: (time: string, clock: string) =>
    `${time} (${clock})`,
  noMarkYet: "No mark",
  feedLine: (status: string) => status,
  listingLine: (ticker: string) => ticker,
  sessionOpen: "Open",
  sessionClosed: "Closed",
  sessionAlwaysOpen: "24h",
};

describe("buildPriceMarkPresentation", () => {
  it("skips cash / na rows", () => {
    const result = buildPriceMarkPresentation({
      priceUpdatedAt: null,
      priceFeedStatus: "na",
      feedStatusLabel: "",
      labels,
      relativeLabel: null,
      clockLabel: null,
    });
    expect(result.applicable).toBe(false);
    expect(result.detailTitle).toBe("");
    expect(result.metaLine).toBeNull();
  });

  it("keeps live+open calm: mark + listing only", () => {
    const result = buildPriceMarkPresentation({
      priceUpdatedAt: "2026-07-06T14:32:00.000Z",
      priceFeedStatus: "live",
      feedStatusLabel: "Live",
      labels,
      relativeLabel: "3m ago",
      clockLabel: "16:32",
      sessionStatus: "open",
      pricingTicker: "60D.F",
    });
    expect(result.applicable).toBe(true);
    expect(result.needsAttention).toBe(false);
    expect(result.markLine).toBe("3m ago (16:32)");
    expect(result.listingLine).toBe("60D.F");
    expect(result.feedLine).toBe("Live");
    expect(result.sessionLine).toBe("Open");
    expect(result.metaLine).toBe("60D.F");
    expect(result.detailTitle).toBe("3m ago (16:32) · 60D.F");
  });

  it("surfaces feed and closed session when notable", () => {
    const result = buildPriceMarkPresentation({
      priceUpdatedAt: null,
      priceFeedStatus: "stale",
      feedStatusLabel: "Stale",
      labels,
      relativeLabel: null,
      clockLabel: null,
      sessionStatus: "closed",
      pricingTicker: "AMZ.DE",
    });
    expect(result.metaLine).toBe("AMZ.DE · Stale · Closed");
    expect(result.detailTitle).toBe("No mark · AMZ.DE · Stale · Closed");
  });

  it("flags stale and unresolved as attention", () => {
    expect(
      buildPriceMarkPresentation({
        priceUpdatedAt: null,
        priceFeedStatus: "stale",
        feedStatusLabel: "Stale",
        labels,
        relativeLabel: null,
        clockLabel: null,
        sessionStatus: "closed",
      }).needsAttention,
    ).toBe(true);
    expect(
      buildPriceMarkPresentation({
        priceUpdatedAt: null,
        priceFeedStatus: "unresolved",
        feedStatusLabel: "No feed",
        labels,
        relativeLabel: null,
        clockLabel: null,
      }).needsAttention,
    ).toBe(true);
  });

  it("uses no-mark copy when timestamps are missing", () => {
    const result = buildPriceMarkPresentation({
      priceUpdatedAt: null,
      priceFeedStatus: "unresolved",
      feedStatusLabel: "No feed",
      labels,
      relativeLabel: null,
      clockLabel: null,
      sessionStatus: "always_open",
    });
    expect(result.markLine).toBe("No mark");
    expect(result.metaLine).toBe("No feed · 24h");
    expect(result.detailTitle).toBe("No mark · No feed · 24h");
  });
});

describe("priceMarkCompactLine", () => {
  it("keeps live marks to relative age so the value column stays money-width", () => {
    const result = buildPriceMarkPresentation({
      priceUpdatedAt: "2026-07-06T14:32:00.000Z",
      priceFeedStatus: "live",
      feedStatusLabel: "Live",
      labels,
      relativeLabel: "3m ago",
      clockLabel: "16:32",
      sessionStatus: "open",
      pricingTicker: "60D.F",
    });
    expect(priceMarkCompactLine(result)).toBe("3m ago");
  });

  it("appends feed status when the mark needs attention", () => {
    const result = buildPriceMarkPresentation({
      priceUpdatedAt: null,
      priceFeedStatus: "stale",
      feedStatusLabel: "Stale",
      labels,
      relativeLabel: "2h ago",
      clockLabel: "12:00",
      sessionStatus: "closed",
      pricingTicker: "AMZ.DE",
    });
    expect(priceMarkCompactLine(result)).toBe("2h ago · Stale");
  });

  it("returns empty when the row has no mark UI", () => {
    const result = buildPriceMarkPresentation({
      priceUpdatedAt: null,
      priceFeedStatus: "na",
      feedStatusLabel: "",
      labels,
      relativeLabel: null,
      clockLabel: null,
    });
    expect(priceMarkCompactLine(result)).toBe("");
  });
});

describe("priceMarkStatusTone", () => {
  it("uses ok for a live open mark", () => {
    const result = buildPriceMarkPresentation({
      priceUpdatedAt: "2026-07-06T14:32:00.000Z",
      priceFeedStatus: "live",
      feedStatusLabel: "Live",
      labels,
      relativeLabel: "3m ago",
      clockLabel: "16:32",
      sessionStatus: "open",
      pricingTicker: "60D.F",
    });
    expect(priceMarkStatusTone(result, "live")).toBe("ok");
  });

  it("uses warn when the mark is stale", () => {
    const result = buildPriceMarkPresentation({
      priceUpdatedAt: null,
      priceFeedStatus: "stale",
      feedStatusLabel: "Stale",
      labels,
      relativeLabel: "2h ago",
      clockLabel: "12:00",
      sessionStatus: "closed",
      pricingTicker: "AMZ.DE",
    });
    expect(priceMarkStatusTone(result, "stale")).toBe("warn");
  });

  it("uses idle when the session is closed on a live feed", () => {
    const result = buildPriceMarkPresentation({
      priceUpdatedAt: "2026-07-06T14:32:00.000Z",
      priceFeedStatus: "live",
      feedStatusLabel: "Live",
      labels,
      relativeLabel: "3m ago",
      clockLabel: "16:32",
      sessionStatus: "closed",
      pricingTicker: "60D.F",
    });
    expect(priceMarkStatusTone(result, "live")).toBe("idle");
  });
});
