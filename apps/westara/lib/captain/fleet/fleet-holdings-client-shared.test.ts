import { describe, expect, it, vi } from "vitest";

import { fetchFleetHoldingsClient } from "@/lib/captain/fleet/fleet-holdings-client-shared";

describe("fetchFleetHoldingsClient", () => {
  it("returns rows on success", async () => {
    const row = {
      id: "h1",
      symbol: "AAPL",
      assetClass: "us_equity",
      accountId: "a1",
      accountName: "Broker",
      quantity: 10,
      marketValue: 1000,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ rows: [row] }),
      }),
    );

    await expect(fetchFleetHoldingsClient()).resolves.toEqual([row]);
    expect(fetch).toHaveBeenCalledWith("/api/fleet/holdings", {
      cache: "no-store",
    });
  });

  it("throws when the response is not ok", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error: "Unauthorized" }),
      }),
    );

    await expect(fetchFleetHoldingsClient()).rejects.toThrow("Unauthorized");
  });
});
