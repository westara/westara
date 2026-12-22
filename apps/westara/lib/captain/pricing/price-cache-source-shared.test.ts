import { describe, expect, it } from "vitest";

import {
  isPriceCacheE2eStub,
  PRICE_CACHE_E2E_SOURCE,
} from "@/lib/captain/pricing/price-cache-source-shared";

describe("price-cache-source-shared", () => {
  it("exports the canonical e2e source label", () => {
    expect(PRICE_CACHE_E2E_SOURCE).toBe("e2e_stub");
  });

  it("detects e2e stubs case-insensitively", () => {
    expect(isPriceCacheE2eStub("e2e_stub")).toBe(true);
    expect(isPriceCacheE2eStub("E2E_STUB")).toBe(true);
    expect(isPriceCacheE2eStub(" e2e_stub ")).toBe(true);
    expect(isPriceCacheE2eStub("yfinance")).toBe(false);
    expect(isPriceCacheE2eStub("polygon_prev")).toBe(false);
    expect(isPriceCacheE2eStub(null)).toBe(false);
    expect(isPriceCacheE2eStub(undefined)).toBe(false);
  });
});
