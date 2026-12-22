import { describe, expect, it, vi } from "vitest";

import { fetchLogbookListClient } from "@/lib/captain/reports/logbook-list-client-shared";

describe("fetchLogbookListClient", () => {
  it("returns list result on success", async () => {
    const result = {
      rows: [],
      page: 1,
      pageSize: 25,
      totalCount: 0,
      totalPages: 0,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => result,
      }),
    );

    await expect(
      fetchLogbookListClient({
        page: 1,
        pageSize: 25,
        query: "",
        accountFilters: [],
        yearFilters: [],
        typeFilters: [],
        sortBy: "transactionDate",
        sortDir: "desc",
      }),
    ).resolves.toEqual(result);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/api/logbook/transactions?"),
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
      fetchLogbookListClient({
        page: 1,
        pageSize: 25,
        query: "",
        accountFilters: [],
        yearFilters: [],
        typeFilters: [],
        sortBy: "transactionDate",
        sortDir: "desc",
      }),
    ).rejects.toThrow("Unauthorized");
  });
});
