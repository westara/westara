import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

function sliceRefreshFleetPrices(): string {
  const src = readFileSync(
    path.join(process.cwd(), "lib/captain/pricing/price-service.ts"),
    "utf8",
  );
  const start = src.indexOf("export async function refreshFleetPrices");
  const next = src.indexOf("export async function refreshAllFleetPrices");
  expect(start).toBeGreaterThan(-1);
  expect(next).toBeGreaterThan(start);
  return src.slice(start, next);
}

describe("refreshFleetPrices tenant-txn split", () => {
  it("fetches quotes and FX outside withUserDb (idle-in-tx 10s)", () => {
    const fn = sliceRefreshFleetPrices();

    expect(fn.match(/withUserDb\(/g)?.length).toBe(2);
    expect(fn).toContain("withServiceDb");
    expect(fn).toContain("refreshPriceCacheForSymbols");
    expect(fn).toContain("refreshFxRates");
    expect(fn).toContain("applyPricesToUserHoldings");
    expect(fn).toContain("upsertAumSnapshot");

    const prepReturn = fn.indexOf(
      "return { userHoldings, baseCurrency, instruments, etoroAccountIds };",
    );
    // FX for the cost guard runs in buildQuoteHintsFromPlan (getFxRateQuote).
    const fxQuote = fn.indexOf("buildQuoteHintsFromPlan");
    const cacheRefresh = fn.indexOf("refreshPriceCacheForSymbols");
    const fxRefresh = fn.indexOf("refreshFxRates");
    const apply = fn.indexOf("applyPricesToUserHoldings");

    expect(prepReturn).toBeGreaterThan(-1);
    expect(fxQuote).toBeGreaterThan(prepReturn);
    expect(cacheRefresh).toBeGreaterThan(fxQuote);
    expect(fxRefresh).toBeGreaterThan(cacheRefresh);
    expect(apply).toBeGreaterThan(fxRefresh);
  });
});
