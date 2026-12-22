import { describe, expect, it, vi } from "vitest";

import { fetchWatchlistClient } from "@/lib/captain/radar/watchlist-client-shared";

describe("fetchWatchlistClient", () => {
  it("returns rows on success", async () => {
    const row = {
      id: "w1",
      symbol: "AAPL",
      assetClass: "us_equity",
      notes: null,
      createdAt: "2026-01-01T00:00:00.000Z",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ rows: [row] }),
      }),
    );

    await expect(fetchWatchlistClient()).resolves.toEqual([row]);
    expect(fetch).toHaveBeenCalledWith("/api/watchlist", {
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

    await expect(fetchWatchlistClient()).rejects.toThrow("Unauthorized");
  });
});
