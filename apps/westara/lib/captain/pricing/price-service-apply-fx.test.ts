import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

function sliceApply(): string {
  const src = readFileSync(
    path.join(process.cwd(), "lib/captain/pricing/price-service-apply.ts"),
    "utf8",
  );
  const start = src.indexOf("async function applyPricesToUserHoldings(");
  const next = src.indexOf(
    "export function storedLastPredatesTrustCutoff(",
    start,
  );
  expect(start).toBeGreaterThan(-1);
  expect(next).toBeGreaterThan(start);
  return src.slice(start, next);
}

describe("applyPricesToUserHoldings FX + shared history", () => {
  it("requests the cache currencies (EUR) from FX, not only holding currencies", () => {
    const fn = sliceApply();
    expect(fn).toContain("priceApplyFxCurrencies(");
    expect(fn).toContain("prices.map((p) => String(p.currency))");
    expect(fn).toContain("nativePriceFromCacheRow(");
    expect(fn).not.toMatch(/get\("EUR"\)\s*\?\?\s*1/);
  });

  it("writes the EUR cache close to price_history, not the user-base lastPrice", () => {
    const fn = sliceApply();
    expect(fn).toContain("eurCloseForPriceHistory(");
    expect(fn).toContain("row.historyClose");
    expect(fn).not.toMatch(
      /recordTodayClose\([\s\S]{0,200}row\.lastPrice\s*,?\s*\)/,
    );
  });

  it("does not stamp Berlin today onto the xbt.live tape", () => {
    const fn = sliceApply();
    expect(fn).toMatch(/pricingRoute\.kind === "xbt_live"\s*\?\s*null/);
  });

  it("backfills a short xbt.live tape from the daily reference", () => {
    const src = readFileSync(
      path.join(process.cwd(), "lib/captain/pricing/price-cache-refresh.ts"),
      "utf8",
    );
    expect(src).toContain("xbtReferenceHistoryNeedsBackfill");
    expect(src).toContain("fetchXbtDailyReferenceSeries");
    expect(src).toContain("appendXbtReferenceSeriesIfAbsent");
  });
});
