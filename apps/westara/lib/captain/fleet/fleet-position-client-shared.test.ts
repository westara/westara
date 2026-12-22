import { describe, expect, it, vi } from "vitest";

import { fetchFleetPositionClient } from "@/lib/captain/fleet/fleet-position-client-shared";

describe("fetchFleetPositionClient", () => {
  it("returns position payload on success", async () => {
    const payload = {
      priceHistory: [{ date: "2026-01-01", close: 100 }],
      transactions: [],
      indicatorSeries: [],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => payload,
      }),
    );

    await expect(
      fetchFleetPositionClient({
        symbol: "AAPL",
        assetClass: "us_equity",
        accountId: "acc-1",
      }),
    ).resolves.toEqual(payload);
    expect(fetch).toHaveBeenCalledWith(
      "/api/fleet/position?symbol=AAPL&assetClass=us_equity&accountId=acc-1",
      { cache: "no-store" },
    );
  });

  it("sends the Price listing so history is not keyed by a colliding book symbol", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ priceHistory: [], transactions: [] }),
      }),
    );

    await fetchFleetPositionClient({
      symbol: "TOI",
      assetClass: "eu_equity",
      accountId: "acc-1",
      pricingTicker: "60D.F",
    });
    expect(fetch).toHaveBeenCalledWith(
      "/api/fleet/position?symbol=TOI&assetClass=eu_equity&accountId=acc-1&pricingTicker=60D.F",
      { cache: "no-store" },
    );
  });

  it("throws when the response is not ok", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error: "Unauthorized" }),
      }),
    );

    await expect(
      fetchFleetPositionClient({
        symbol: "AAPL",
        assetClass: "us_equity",
        accountId: "acc-1",
      }),
    ).rejects.toThrow("Unauthorized");
  });

  it("skips fundamentals fetch for non-equity classes", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { fetchFleetFundamentalsClient } = await import(
      "@/lib/captain/fleet/fleet-position-client-shared"
    );

    await expect(
      fetchFleetFundamentalsClient({
        symbol: "BTC",
        assetClass: "bitcoin",
      }),
    ).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches deferred fundamentals for equities", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        fundamentals: {
          symbol: "AAPL",
          peTtm: 28,
          roic: null,
          revenueGrowthYoy: null,
          netDebtToEbitda: null,
          dividendYield: null,
          asOf: null,
          source: "finnhub",
          fetchedAt: "2026-07-28T00:00:00.000Z",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { fetchFleetFundamentalsClient } = await import(
      "@/lib/captain/fleet/fleet-position-client-shared"
    );

    await expect(
      fetchFleetFundamentalsClient({
        symbol: "AAPL",
        assetClass: "us_equity",
        pricingTicker: "NASDAQ:AAPL",
      }),
    ).resolves.toMatchObject({ symbol: "AAPL", peTtm: 28 });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/fleet/fundamentals?symbol=AAPL&assetClass=us_equity&pricingTicker=NASDAQ%3AAAPL",
      { cache: "no-store" },
    );
  });
});
