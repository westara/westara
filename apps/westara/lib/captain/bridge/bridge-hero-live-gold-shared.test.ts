import { describe, expect, it } from "vitest";

import {
  applyBridgeHeroLiveOverlay,
  BRIDGE_HERO_LIVE_REFETCH_DEBOUNCE_MS,
  decideBridgeHeroLiveGold,
  readBridgeHeroLiveBarStats,
  resolveBridgeHeroLiveOverlay,
  shouldRefetchBridgeHeroLiveGold,
} from "./bridge-hero-live-gold-shared";

describe("decideBridgeHeroLiveGold", () => {
  it("replaces the hero and refreshes the page only when the gold total changed", () => {
    expect(
      decideBridgeHeroLiveGold({ paintedTotal: 100_000, liveTotal: 101_250 }),
    ).toEqual({ replaceHero: true, refreshPage: true });
  });

  it("does not overlay or reload the morning snapshot when the total is unchanged", () => {
    expect(
      decideBridgeHeroLiveGold({ paintedTotal: 100_000, liveTotal: 100_000 }),
    ).toEqual({ replaceHero: false, refreshPage: false });
    expect(
      decideBridgeHeroLiveGold({
        paintedTotal: 100_000.004,
        liveTotal: 100_000.001,
      }),
    ).toEqual({ replaceHero: false, refreshPage: false });
  });

  it("ignores missing or non-finite live totals", () => {
    expect(
      decideBridgeHeroLiveGold({ paintedTotal: 100_000, liveTotal: null }),
    ).toEqual({ replaceHero: false, refreshPage: false });
    expect(
      decideBridgeHeroLiveGold({
        paintedTotal: 100_000,
        liveTotal: Number.NaN,
      }),
    ).toEqual({ replaceHero: false, refreshPage: false });
  });
});

describe("shouldRefetchBridgeHeroLiveGold", () => {
  it("refetches on the first visible call and then respects the debounce", () => {
    expect(
      shouldRefetchBridgeHeroLiveGold({
        nowMs: 1_000,
        lastRefetchMs: null,
        documentHidden: false,
      }),
    ).toBe(true);
    expect(
      shouldRefetchBridgeHeroLiveGold({
        nowMs: 1_000 + BRIDGE_HERO_LIVE_REFETCH_DEBOUNCE_MS - 1,
        lastRefetchMs: 1_000,
        documentHidden: false,
      }),
    ).toBe(false);
    expect(
      shouldRefetchBridgeHeroLiveGold({
        nowMs: 1_000 + BRIDGE_HERO_LIVE_REFETCH_DEBOUNCE_MS,
        lastRefetchMs: 1_000,
        documentHidden: false,
      }),
    ).toBe(true);
  });

  it("skips while the document is hidden", () => {
    expect(
      shouldRefetchBridgeHeroLiveGold({
        nowMs: 20_000,
        lastRefetchMs: null,
        documentHidden: true,
      }),
    ).toBe(false);
  });
});

describe("readBridgeHeroLiveBarStats", () => {
  it("reads gold and optional Tag fields from a bar-stats payload", () => {
    expect(
      readBridgeHeroLiveBarStats({
        ok: true,
        hasFleetData: true,
        totalAum: 110_000,
        dayChange: 250,
        dayChangePct: 0.23,
      }),
    ).toEqual({
      totalAum: 110_000,
      dayChange: 250,
      dayChangePct: 0.23,
    });
    expect(
      readBridgeHeroLiveBarStats({
        ok: true,
        hasFleetData: true,
        totalAum: 110_000,
      }),
    ).toEqual({ totalAum: 110_000 });
    expect(
      readBridgeHeroLiveBarStats({
        ok: true,
        hasFleetData: true,
        totalAum: 110_000,
        dayChange: null,
        dayChangePct: null,
      }),
    ).toEqual({
      totalAum: 110_000,
      dayChange: null,
      dayChangePct: null,
    });
  });

  it("rejects failed or incomplete payloads", () => {
    expect(readBridgeHeroLiveBarStats({ ok: false, totalAum: 0 })).toBeNull();
    expect(readBridgeHeroLiveBarStats({ ok: true })).toBeNull();
    expect(
      readBridgeHeroLiveBarStats({
        ok: true,
        hasFleetData: false,
        totalAum: 0,
      }),
    ).toBeNull();
    expect(
      readBridgeHeroLiveBarStats({ ok: true, totalAum: 110_000 }),
    ).toBeNull();
  });
});

describe("applyBridgeHeroLiveOverlay", () => {
  const painted = {
    totalAum: 100_000,
    dayChange: 80,
    dayChangePct: 0.08,
  };

  it("keeps painted Tag when live has no dayChange", () => {
    expect(applyBridgeHeroLiveOverlay(painted, { totalAum: 110_000 })).toEqual({
      totalAum: 110_000,
      dayChange: 80,
      dayChangePct: 0.08,
    });
  });

  it("replaces Tag euros and measures Heute % against the live gold", () => {
    const merged = applyBridgeHeroLiveOverlay(painted, {
      totalAum: 110_000,
      dayChange: 250,
      dayChangePct: 0.23,
    });
    expect(merged.totalAum).toBe(110_000);
    expect(merged.dayChange).toBe(250);
    // 250 / (110.000 − 250), not bar-stats' quoted-book 0,23 %.
    expect(merged.dayChangePct).toBeCloseTo((250 / 109_750) * 100, 10);
  });

  it("keeps omitted Tag when painted has no quoted day", () => {
    expect(
      applyBridgeHeroLiveOverlay(
        { totalAum: 3_598, dayChange: null, dayChangePct: null },
        { totalAum: 3_580 },
      ),
    ).toEqual({
      totalAum: 3_580,
      dayChange: null,
      dayChangePct: null,
    });
  });

  it("omits Tag when live bar-stats sends explicit null", () => {
    expect(
      applyBridgeHeroLiveOverlay(painted, {
        totalAum: 110_000,
        dayChange: null,
        dayChangePct: null,
      }),
    ).toEqual({
      totalAum: 110_000,
      dayChange: null,
      dayChangePct: null,
    });
  });
});

describe("resolveBridgeHeroLiveOverlay", () => {
  const painted = {
    totalAum: 100_000,
    dayChange: 80,
    dayChangePct: 0.08,
  };

  it("overlays live gold when it differs from painted", () => {
    const merged = resolveBridgeHeroLiveOverlay({
      enabled: true,
      painted,
      live: { totalAum: 110_000, dayChange: 250, dayChangePct: 0.23 },
      baselinePaintedCents: 10_000_000,
    });
    expect(merged?.totalAum).toBe(110_000);
    expect(merged?.dayChange).toBe(250);
    expect(merged?.dayChangePct).toBeCloseTo((250 / 109_750) * 100, 10);
  });

  it("drops overlay when painted moved to a third total", () => {
    expect(
      resolveBridgeHeroLiveOverlay({
        enabled: true,
        painted: { ...painted, totalAum: 120_000 },
        live: { totalAum: 110_000 },
        baselinePaintedCents: 10_000_000,
      }),
    ).toBeNull();
  });

  it("overlays gold and drops painted Tag when live quotes disappear", () => {
    expect(
      resolveBridgeHeroLiveOverlay({
        enabled: true,
        painted,
        live: { totalAum: 110_000, dayChange: null, dayChangePct: null },
        baselinePaintedCents: 10_000_000,
      }),
    ).toEqual({
      totalAum: 110_000,
      dayChange: null,
      dayChangePct: null,
    });
  });

  it("returns null when disabled or live matches painted", () => {
    expect(
      resolveBridgeHeroLiveOverlay({
        enabled: false,
        painted,
        live: { totalAum: 110_000 },
        baselinePaintedCents: 10_000_000,
      }),
    ).toBeNull();
    expect(
      resolveBridgeHeroLiveOverlay({
        enabled: true,
        painted,
        live: { totalAum: 100_000 },
        baselinePaintedCents: 10_000_000,
      }),
    ).toBeNull();
  });
});
