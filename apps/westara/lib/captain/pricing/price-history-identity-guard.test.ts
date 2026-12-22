/**
 * Mechanical guard: history write/read must go through listing-key helpers.
 * Bare book symbols (TOI) must not be the store key when a Price listing exists.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { westaraAppRoot } from "@/lib/monorepo-root";

const ROOT = westaraAppRoot();

describe("price history identity guard", () => {
  it("seeds and records closes under priceHistoryStorageSymbol", () => {
    const service = readFileSync(
      path.join(ROOT, "lib/captain/pricing/price-history-service.ts"),
      "utf8",
    );
    expect(service).toContain("priceHistoryStorageSymbol");
    expect(service).toMatch(
      /recordTodayClose\(\s*instrument: PriceInstrumentRef/,
    );
    expect(service).toContain("deleteBookSymbolHistoryWhenListingDiffers");
    expect(service).toContain("shouldSkipHistoryBackfill");
    expect(service).toContain("vendorHistoryMeetsTarget");
    expect(service).toMatch(
      /export async function countPriceHistoryDays\(\s*ref: PriceInstrumentRef/,
    );
  });

  it("Radar counts listing history days, not the book nickname tape", () => {
    const radar = readFileSync(
      path.join(ROOT, "lib/captain/radar/index.ts"),
      "utf8",
    );
    expect(radar).toContain("getUserInstrumentsBySymbols");
    expect(radar).toContain("countPriceHistoryDays");
    expect(radar).toContain("pricingTicker:");
  });

  it("position history extend is listing-keyed and opt-in", () => {
    const route = readFileSync(
      path.join(ROOT, "app/api/fleet/position/history/extend/route.ts"),
      "utf8",
    );
    expect(route).toContain("resolveHistoryInstrumentRef");
    expect(route).toContain("extendPriceHistoryForSymbol");
    expect(route).toContain("getUserInstrument");
  });

  it("position history resolves the stored listing when the query omits it", () => {
    const route = readFileSync(
      path.join(ROOT, "app/api/fleet/position/route.ts"),
      "utf8",
    );
    expect(route).toContain("resolveHistoryInstrumentRef");
    expect(route).toContain("getUserInstrument");
    expect(route).toContain("history_heal_failed");
  });

  it("Fleet history reads go through listing lookup helpers", () => {
    const fleet = readFileSync(
      path.join(ROOT, "lib/captain/fleet/index.ts"),
      "utf8",
    );
    expect(fleet).toContain("priceHistoryLookupSymbols");
    expect(fleet).toContain("getSymbolPriceHistory");

    const sparkline = readFileSync(
      path.join(ROOT, "lib/captain/fleet/sparkline-history.ts"),
      "utf8",
    );
    expect(sparkline).toContain("uniquePriceHistoryLookupSymbols");
    expect(sparkline).toContain("resolvePriceHistorySeries");
  });

  it("book-tape purge refuses a nickname still used as a storage key", () => {
    const service = readFileSync(
      path.join(ROOT, "lib/captain/pricing/price-history-service.ts"),
      "utf8",
    );
    expect(service).toContain("priceHistoryBookKeyStillInUse");
  });

  it("position sheet period change uses the healed-return helper", () => {
    const sheet = readFileSync(
      path.join(ROOT, "components/captain/fleet/fleet-position-sheet.tsx"),
      "utf8",
    );
    expect(sheet).toContain("periodReturnFromPriceHistory");
    expect(sheet).toContain("buildPositionChartOverlay");
    expect(sheet).not.toMatch(
      /chartData\[0\]\?\.close[\s\S]{0,80}chartData\[chartData\.length/,
    );
  });
});
