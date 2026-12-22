import { afterEach, describe, expect, it, vi } from "vitest";

/** Empty fx_rates table: every select chain resolves to []. */
function emptyDb() {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "from", "where", "orderBy"]) {
    chain[m] = () => chain;
  }
  chain.limit = async () => [];
  return chain;
}

vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: unknown) => unknown) => fn(emptyDb()),
  withOwnerDb: async () => undefined,
}));
vi.mock("@/lib/captain/pricing/pricing-credentials", () => ({
  resolvePricingCredentials: async () => ({}),
}));
vi.mock("@/lib/captain/fx/fx-coingecko", () => ({
  fetchBtcPriceInEur: async () => null,
}));
vi.mock("@/lib/captain/fx/fx-ecb", () => ({
  fetchEcbReferenceRate: async () => null,
}));
vi.mock("@/lib/captain/fx/fx-yahoo", () => ({
  fetchYahooFxPair: async () => null,
}));

import { getFxRatesToBase } from "@/lib/captain/fx/fx-service";

describe("getFxRatesToBase", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("leaves a missing rate out of the map instead of storing 1", async () => {
    // No provider keys, no DB row, no static fallback for JPY → missing.
    const rates = await getFxRatesToBase(["JPY", "EUR"], "EUR");
    expect(rates.get("EUR")).toBe(1);
    expect(rates.has("JPY")).toBe(false);
  });

  it("keeps a static fallback for display and drops it when booking", async () => {
    const display = await getFxRatesToBase(["USD"], "EUR");
    expect(display.get("USD")).toBe(0.92);
    const bookable = await getFxRatesToBase(["USD"], "EUR", undefined, {
      bookableOnly: true,
    });
    expect(bookable.has("USD")).toBe(false);
    expect(bookable.get("EUR")).toBe(1);
  });
});
