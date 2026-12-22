import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { usdEurRateForMark } from "@/lib/captain/fx/fx-shared";
import {
  isXbtForkSymbol,
  parseXbtDailyReference,
  parseXbtDailyReferenceSeries,
  parseXbtLivePrintUsd,
  resolveManualAddPrice,
  XBT_FORK_BOOK_SYMBOL,
  XBT_LIVE_SOURCE,
  xbtForkBookSymbol,
  xbtHoldingMarkNeedsRefresh,
  xbtReferenceHistoryNeedsBackfill,
  xbtReferenceSpanDays,
} from "@/lib/captain/pricing/xbt-live-shared";

const LATEST = {
  method: "xbt.live-ref-v1",
  last_final: {
    date: "2026-10-28",
    price_usd: 301.75481,
    open_usd: 321.55,
    high_usd: 327.67102,
    low_usd: 237.38126,
    close_usd: 311.53,
    volume_usd: 979446,
    method: "xbt.live-ref-v1",
    finalized_at: "2026-10-29T01:07:22.966Z",
  },
  live: {
    price_usd: 266.45,
    source: "Neoxa XBT/USDC",
    at: "2026-10-29T13:45:45.320Z",
  },
};

describe("xbt fork identity", () => {
  it("keeps bare XBT on Bitcoin and books the fork as BTCB2", () => {
    expect(isBtcSymbol("XBT")).toBe(true);
    expect(isXbtForkSymbol("XBT")).toBe(false);
    expect(isBtcSymbol("BTCB2")).toBe(false);
    expect(isXbtForkSymbol("BTCB2")).toBe(true);
    expect(isXbtForkSymbol("bip110")).toBe(true);
    expect(xbtForkBookSymbol("BIP110")).toBe(XBT_FORK_BOOK_SYMBOL);
    expect(xbtForkBookSymbol("XBT")).toBeNull();
    expect(
      xbtHoldingMarkNeedsRefresh({
        symbol: "BTCB2",
        lastPrice: 0,
        priceUpdatedAt: null,
      }),
    ).toBe(true);
    expect(
      xbtHoldingMarkNeedsRefresh({
        symbol: "BTC",
        lastPrice: 0,
        priceUpdatedAt: null,
      }),
    ).toBe(false);
    expect(
      xbtHoldingMarkNeedsRefresh({
        symbol: "BTCB2",
        lastPrice: 248,
        priceUpdatedAt: new Date(),
      }),
    ).toBe(false);
  });

  it("prices a manual XBT* add from xbt.live and never as Bitcoin", () => {
    const resolved = resolveManualAddPrice("XBT*");
    expect(resolved).toEqual({
      symbol: "XBT*",
      bookSymbol: "BTCB2",
      source: "xbt.live",
      footnoteKey: "instrumentSetup.xbtFootnote",
    });
    expect(resolved?.source).toBe("xbt.live");
    expect(resolved?.source).not.toBe("coingecko");
    expect(resolved?.bookSymbol).toBe("BTCB2");
    expect(resolved?.bookSymbol).not.toBe("BTC");
    expect(resolved?.symbol).not.toMatch(/bitcoin/i);
    expect(resolved?.symbol).not.toBe("BTC");
    expect(resolved?.footnoteKey).toBe("instrumentSetup.xbtFootnote");
    expect(isBtcSymbol("XBT*")).toBe(false);
    expect(isXbtForkSymbol("xbt*")).toBe(true);
    expect(resolveManualAddPrice("XBT")).toBeNull();
    const footnotes: Record<string, string> = {
      en: "*Bitcoin on the Blake2b Chain",
      de: "*Bitcoin auf der Blake2b-Chain",
      fr: "*Bitcoin sur la chaîne Blake2b",
      es: "*Bitcoin en la cadena Blake2b",
      it: "*Bitcoin sulla catena Blake2b",
      nl: "*Bitcoin op de Blake2b-chain",
      pl: "*Bitcoin na łańcuchu Blake2b",
      pt: "*Bitcoin na cadeia Blake2b",
      el: "*Bitcoin στην αλυσίδα Blake2b",
      da: "*Bitcoin på Blake2b-kæden",
      ru: "*Bitcoin в сети Blake2b",
    };
    for (const [locale, footnote] of Object.entries(footnotes)) {
      const messages = JSON.parse(
        readFileSync(
          new URL(
            `../../i18n/namespace-snippets/budget-fleet-logbook-${locale}.json`,
            import.meta.url,
          ),
          "utf8",
        ),
      ) as {
        fleet: { viewXbtNote: string };
        instrumentSetup: { xbtFootnote: string };
      };
      expect(messages.instrumentSetup.xbtFootnote).toBe(footnote);
      expect(messages.fleet.viewXbtNote).toBe(footnote);
      expect(footnote.startsWith("*Bitcoin")).toBe(true);
      expect(footnote).toContain("Blake2b");
    }
  });
});

describe("usdEurRateForMark", () => {
  it("drops a missing or fallback quote", () => {
    expect(usdEurRateForMark({ source: "ecb", rate: 0.92 })).toBe(0.92);
    expect(usdEurRateForMark({ source: "missing", rate: 0.92 })).toBeNull();
    expect(usdEurRateForMark({ source: "fallback", rate: 0.92 })).toBeNull();
    expect(usdEurRateForMark({ source: "ecb", rate: 0 })).toBeNull();
  });
});

describe("parseXbtDailyReference", () => {
  it("reads last_final.price_usd and ignores the live print", () => {
    expect(parseXbtDailyReference(LATEST)).toEqual({
      date: "2026-10-28",
      priceUsd: 301.75481,
      method: "xbt.live-ref-v1",
    });
    expect(parseXbtLivePrintUsd(LATEST)).toBe(266.45);
    expect(XBT_LIVE_SOURCE).toBe("xbt.live");
  });

  it("keeps a missing or non-positive live print off the probe", () => {
    expect(parseXbtLivePrintUsd({ live: { price_usd: 0 } })).toBeNull();
    expect(parseXbtLivePrintUsd({ last_final: LATEST.last_final })).toBeNull();
    expect(parseXbtDailyReference({ live: { price_usd: 266.45 } })).toBeNull();
  });

  it("drops a day before the reference starts, a bad price, and a missing day", () => {
    expect(
      parseXbtDailyReference({
        last_final: {
          date: "2026-08-01",
          price_usd: 10,
          method: "xbt.live-ref-v1",
        },
      }),
    ).toBeNull();
    expect(
      parseXbtDailyReference({
        last_final: {
          date: "2026-10-28",
          price_usd: 0,
          method: "xbt.live-ref-v1",
        },
      }),
    ).toBeNull();
    expect(parseXbtDailyReference({ live: { price_usd: 266 } })).toBeNull();
  });

  it("rejects a missing or foreign method", () => {
    expect(
      parseXbtDailyReference({
        method: "xbt.live-ref-v1",
        last_final: { date: "2026-10-28", price_usd: 301.75 },
      }),
    ).toBeNull();
    expect(
      parseXbtDailyReference({
        last_final: {
          date: "2026-10-28",
          price_usd: 301.75,
          method: "vwap-1h",
        },
      }),
    ).toBeNull();
  });
});

describe("parseXbtDailyReferenceSeries", () => {
  it("keeps only xbt.live-ref-v1 days on or after the series start", () => {
    expect(
      parseXbtDailyReferenceSeries({
        method: "xbt.live-ref-v1",
        data: [
          { date: "2026-09-01", price_usd: 164.8, method: "xbt.live-ref-v1" },
          { date: "2026-08-31", price_usd: 90, method: "xbt.live-ref-v1" },
          { date: "2026-09-02", price_usd: 137.1, method: "vwap-1h" },
          { date: "2026-09-03", price_usd: 290.4 },
        ],
      }),
    ).toEqual([
      { date: "2026-09-01", priceUsd: 164.8, method: "xbt.live-ref-v1" },
    ]);
    expect(
      parseXbtDailyReferenceSeries({
        method: "vwap-1h",
        data: [
          { date: "2026-09-01", price_usd: 164.8, method: "xbt.live-ref-v1" },
        ],
      }),
    ).toEqual([]);
  });
});

describe("xbtReferenceHistoryNeedsBackfill", () => {
  it("asks for the daily series only while stored days are short of the span", () => {
    expect(xbtReferenceSpanDays("2026-09-01")).toBe(1);
    expect(xbtReferenceSpanDays("2026-09-02")).toBe(2);
    expect(xbtReferenceSpanDays("2026-08-01")).toBe(0);
    expect(xbtReferenceHistoryNeedsBackfill(0, "2026-09-02")).toBe(true);
    expect(xbtReferenceHistoryNeedsBackfill(2, "2026-09-02")).toBe(false);
    expect(xbtReferenceHistoryNeedsBackfill(1, "2026-08-01")).toBe(false);
  });
});
