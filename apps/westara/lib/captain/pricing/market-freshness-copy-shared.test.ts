import { describe, expect, it } from "vitest";

import {
  createMarketFreshnessTranslator,
  presentMarketFreshness,
} from "@/lib/captain/pricing/market-freshness-copy-shared";
import deMessages from "@/messages/de.json";
import enMessages from "@/messages/en.json";

const NOW = Date.parse("2026-07-06T14:35:00.000Z");

const sampleRows = [
  {
    priceUpdatedAt: "2026-07-06T12:30:00.000Z",
    priceFeedStatus: "live" as const,
  },
  {
    priceUpdatedAt: "2026-07-06T14:32:00.000Z",
    priceFeedStatus: "stale" as const,
  },
  {
    priceUpdatedAt: null,
    priceFeedStatus: "unresolved" as const,
  },
  {
    priceUpdatedAt: null,
    priceFeedStatus: "na" as const,
  },
];

describe("presentMarketFreshness", () => {
  it("localizes English meta and detail strings", () => {
    const t = createMarketFreshnessTranslator(enMessages);
    const summary = presentMarketFreshness(
      sampleRows,
      {
        fxAsOf: "2026-07-06T09:15:00.000Z",
        fxStale: true,
        now: NOW,
      },
      t,
      "en",
    );

    expect(summary.needsFeedCount).toBe(2);
    expect(summary.metaSegments[0]).toMatch(/^Prices /);
    expect(summary.metaSegments.at(-1)).toBe("2 need feed");
    expect(summary.needsFeedMetaIndex).toBe(summary.metaSegments.length - 1);
    expect(summary.fxMetaIndex).toBe(1);
    expect(summary.fxCompactIndex).toBe(1);
    expect(summary.metaChromeSegments).toContain("FX stale");
    expect(
      summary.metaChromeSegments.some((segment) => segment.includes("2026")),
    ).toBe(false);
    expect(summary.detailTitle).toContain("Freshest mark");
    expect(summary.detailTitle).toContain("oldest");
    expect(summary.detailTitle).toContain("2 positions need feed");
    expect(summary.oldestPriceRelativeLabel).toBeTruthy();
  });

  it("localizes German meta and detail strings", () => {
    const t = createMarketFreshnessTranslator(deMessages);
    const summary = presentMarketFreshness(
      sampleRows,
      {
        fxAsOf: "2026-07-06T09:15:00.000Z",
        fxStale: true,
        now: NOW,
      },
      t,
      "de",
    );

    expect(summary.metaSegments[0]).toMatch(/^Preise /);
    expect(
      summary.metaSegments.some((segment) => segment.includes("veraltet")),
    ).toBe(true);
    expect(summary.metaSegments.at(-1)).toBe("2 ohne Kurs");
    expect(summary.detailTitle).toContain("2 Positionen brauchen Kurs");
    expect(summary.priceRelativeLabel).toBe("vor 3 Min.");
  });

  it("does not treat delayed marks as need-feed", () => {
    const t = createMarketFreshnessTranslator(enMessages);
    const summary = presentMarketFreshness(
      [
        {
          priceUpdatedAt: "2026-07-06T14:20:00.000Z",
          priceFeedStatus: "delayed",
        },
        {
          priceUpdatedAt: "2026-07-06T14:32:00.000Z",
          priceFeedStatus: "live",
        },
      ],
      { now: NOW },
      t,
      "en",
    );
    expect(summary.needsFeedCount).toBe(0);
    expect(
      summary.metaSegments.some((segment) => /need feed/.test(segment)),
    ).toBe(false);
  });
});
