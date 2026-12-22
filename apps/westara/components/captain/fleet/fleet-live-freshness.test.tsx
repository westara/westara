import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-fleet-copy", () => ({
  useFleetCopy: () => ({
    fxTooltip: {
      rateLine: (native: string, rate: string, base: string) =>
        `1 ${native} = ${rate} ${base}`,
      asOf: (time: string) => `Stand ${time}`,
      stale: "Veralteter Kurs",
      ecbReference: (date: string) => `EZB-Referenzkurs ${date}`,
      ecbAttribution: "Quelle: EZB",
      compact: (native: string, rate: string) => `${native} ${rate}`,
      more: (count: number) => `+${count}`,
      pairsAria: (line: string) => `Kurse ${line}`,
    },
  }),
}));

vi.mock("@/hooks/use-format-locale", () => ({
  useFormatLocale: () => "de-DE",
}));

import type { FleetPageFreshnessSnapshot } from "@/lib/captain/fleet/fleet-page-freshness-store";

const liveSnapshot = vi.hoisted(() => ({
  value: null as FleetPageFreshnessSnapshot | null,
}));

vi.mock("@/lib/captain/fleet/fleet-page-freshness-store", () => ({
  useFleetPageFreshness: () => liveSnapshot.value,
  resetFleetPageFreshness: () => {
    liveSnapshot.value = null;
  },
}));

import { FleetLiveMarketFreshness } from "@/components/captain/fleet/fleet-live-freshness";
import { collectActiveFxPairs } from "@/lib/captain/fleet/fleet-fx-pairs-shared";
import { resetFleetPageFreshness } from "@/lib/captain/fleet/fleet-page-freshness-store";
import { summarizeMarketFreshness } from "@/lib/captain/pricing/market-freshness-shared";

const NOW = Date.parse("2026-10-04T12:00:00.000Z");

describe("FleetLiveMarketFreshness", () => {
  beforeEach(() => {
    resetFleetPageFreshness();
  });

  it("prints FX rates in the sync panel instead of a nested tooltip", () => {
    const summary = summarizeMarketFreshness(
      [
        {
          priceUpdatedAt: "2026-10-04T11:45:00.000Z",
          priceFeedStatus: "live",
        },
      ],
      {
        fxAsOf: "2026-10-04T11:45:00.000Z",
        now: NOW,
        hasFxPairs: true,
      },
    );

    const html = renderToStaticMarkup(
      createElement(FleetLiveMarketFreshness, {
        initialSummary: summary,
        baseCurrency: "EUR",
        initialFxPairs: [
          { native: "USD", rate: 0.9234, kind: "fiat", marketValue: 1200 },
        ],
      }),
    );

    expect(html).toContain("FX");
    expect(html).toContain('data-testid="fleet-fx-rates"');
    expect(html).toContain("1 USD = 0,9234 EUR");
    expect(html).toContain(`Stand ${summary.fxLabel}`);
    expect(html).not.toContain('data-slot="tooltip-trigger"');
    expect(html).not.toContain("title=");
  });

  it("names both coins in the FX rates, never the starred XBT code", () => {
    const summary = summarizeMarketFreshness(
      [
        {
          priceUpdatedAt: "2026-10-04T11:45:00.000Z",
          priceFeedStatus: "live",
        },
      ],
      {
        fxAsOf: "2026-10-04T11:45:00.000Z",
        now: NOW,
        hasFxPairs: true,
      },
    );

    const html = renderToStaticMarkup(
      createElement(FleetLiveMarketFreshness, {
        initialSummary: summary,
        baseCurrency: "EUR",
        initialFxPairs: collectActiveFxPairs(
          [
            {
              symbol: "BTC",
              assetClass: "bitcoin",
              currency: "EUR",
              lastPrice: 97_234.5,
              quantity: 1,
              marketValue: 97_234.5,
            },
            {
              symbol: "BTCB2",
              assetClass: "bitcoin",
              currency: "EUR",
              lastPrice: 204.8,
              quantity: 1,
              marketValue: 204.8,
            },
          ],
          "EUR",
        ).pairs,
      }),
    );

    expect(html).toContain("1 Bitcoin BTC = 97.234,50 EUR");
    expect(html).toContain("1 Bitcoin XBT = 204,80 EUR");
    expect(html).not.toMatch(/XBT\*/);
    expect(html).not.toContain("BITCOIN");
  });

  it("labels only the ECB pair and keeps stale for a stale stored pair", () => {
    const summary = {
      ...summarizeMarketFreshness(
        [
          {
            priceUpdatedAt: "2026-10-04T11:45:00.000Z",
            priceFeedStatus: "live",
          },
        ],
        {
          fxAsOf: "2026-10-04T11:45:00.000Z",
          fxStale: true,
          now: NOW,
          hasFxPairs: true,
        },
      ),
      fxReferenceDate: "2026-10-02",
    };
    const pairs = [
      { native: "CAD", rate: 0.65, kind: "fiat" as const, marketValue: 900 },
      { native: "GBP", rate: 1.17, kind: "fiat" as const, marketValue: 800 },
    ];
    liveSnapshot.value = {
      summary,
      fxPairs: pairs,
      fxRateInfo: {
        CAD: { source: "db", asOfDate: "2026-09-20", stale: true },
        GBP: { source: "ecb_reference", asOfDate: "2026-10-02", stale: true },
      },
    };
    const html = renderToStaticMarkup(
      createElement(FleetLiveMarketFreshness, {
        initialSummary: summary,
        baseCurrency: "EUR",
      }),
    );
    expect(html).toContain('data-testid="fx-reference-note"');
    expect(html).toContain("Veralteter Kurs");
  });

  it("shows no ECB note for a live pair even when the page date is set", () => {
    const summary = {
      ...summarizeMarketFreshness(
        [
          {
            priceUpdatedAt: "2026-10-04T11:45:00.000Z",
            priceFeedStatus: "live",
          },
        ],
        { fxAsOf: "2026-10-04T11:45:00.000Z", now: NOW, hasFxPairs: true },
      ),
      fxReferenceDate: "2026-10-02",
    };
    liveSnapshot.value = {
      summary,
      fxPairs: [{ native: "USD", rate: 0.92, kind: "fiat", marketValue: 1000 }],
      fxRateInfo: {
        USD: { source: "live", asOfDate: "2026-10-04", stale: false },
      },
    };
    const html = renderToStaticMarkup(
      createElement(FleetLiveMarketFreshness, {
        initialSummary: summary,
        baseCurrency: "EUR",
      }),
    );
    expect(html).not.toContain("fx-reference-note");
    expect(html).not.toContain("Veralteter Kurs");
  });
});
