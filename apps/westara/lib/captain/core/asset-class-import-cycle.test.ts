import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const LIB = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(LIB, rel), "utf8");

/**
 * Regression for Sentry JAVASCRIPT-NEXTJS-5M: a cycle
 * asset-class-shared -> treasury-shared -> holding-bucket-shared ->
 * instrument-identity-shared -> asset-class-shared threw a TDZ
 * ReferenceError when asset-class-shared was the first module loaded.
 * Each case loads one entry point into a fresh module registry.
 */
describe("captain shared modules load on their own (no import cycle)", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("core/asset-class-shared imports alone without throwing", async () => {
    const mod = await import("@/lib/captain/core/asset-class-shared");
    expect(mod.assetClassLabel("bitcoin")).toBe("Bitcoin");
    expect(mod.SELECTABLE_ASSET_CLASS_OPTIONS.length).toBeGreaterThan(0);
  });

  it("holdings/holding-bucket-shared imports alone without throwing", async () => {
    const mod = await import("@/lib/captain/holdings/holding-bucket-shared");
    expect(typeof mod.classifyHoldingBucket).toBe("function");
  });

  it("instrument-identity-shared still re-exports the cash helpers", async () => {
    const identity = await import(
      "@/lib/captain/pricing/instrument-identity-shared"
    );
    const leaf = await import("@/lib/captain/pricing/cash-symbol-shared");
    expect(identity.isLogbookCashSymbol).toBe(leaf.isLogbookCashSymbol);
    expect(identity.LOGBOOK_CASH_SYMBOLS).toBe(leaf.LOGBOOK_CASH_SYMBOLS);
    expect(leaf.isLogbookCashSymbol(" eur ")).toBe(true);
    expect(leaf.isLogbookCashSymbol("AAPL")).toBe(false);
  });

  it("cash-symbol-shared stays a leaf and holding-bucket-shared avoids the cycle", () => {
    expect(read("pricing/cash-symbol-shared.ts")).not.toMatch(/^\s*import\s/m);
    expect(read("holdings/holding-bucket-shared.ts")).not.toMatch(
      /instrument-identity-shared|asset-class-shared|treasury-shared/,
    );
  });
});
