import { describe, expect, it } from "vitest";

import {
  buildLogbookFilterHref,
  buildLogbookListSearchParams,
  buildLogbookTransactionHref,
  buildOptimisticReplayNetBySymbol,
  LOGBOOK_REALIZED_EXIT_TYPE_FILTERS,
  LOGBOOK_TYPE_FILTER_OPTIONS,
  logbookTransactionRowSelector,
  logbookTypeBadgeClass,
  parseLogbookTransactionId,
  parseLogbookTypesFromSearchParams,
  resolveLogbookOpeningProvenance,
} from "./logbook-table-shared";

describe("logbook table shared", () => {
  it("builds list search params with filters", () => {
    const params = buildLogbookListSearchParams({
      page: 2,
      pageSize: 50,
      query: "  aapl ",
      accountFilters: ["00000000-0000-4000-8000-000000000001"],
      yearFilters: [2024],
      typeFilters: ["buy"],
      sortBy: "transactionDate",
      sortDir: "desc",
    });
    expect(params.get("page")).toBe("2");
    expect(params.get("pageSize")).toBe("50");
    expect(params.get("query")).toBe("aapl");
    expect(params.get("accounts")).toBe("00000000-0000-4000-8000-000000000001");
    expect(params.get("years")).toBe("2024");
    expect(params.get("types")).toBe("buy");
    expect(params.get("enrichRealized")).toBeNull();
  });

  it("omits default all filters", () => {
    const params = buildLogbookListSearchParams({
      page: 1,
      pageSize: 25,
      query: "",
      accountFilters: [],
      yearFilters: [],
      typeFilters: [],
      sortBy: "symbol",
      sortDir: "asc",
    });
    expect(params.has("query")).toBe(false);
    expect(params.has("accounts")).toBe(false);
    expect(params.has("years")).toBe(false);
    expect(params.has("types")).toBe(false);
  });

  it("passes enrichRealized=0 for CSV export fetches", () => {
    const params = buildLogbookListSearchParams({
      page: 1,
      pageSize: 10_000,
      query: "",
      accountFilters: [],
      yearFilters: [],
      typeFilters: [],
      sortBy: "transactionDate",
      sortDir: "asc",
      enrichRealized: false,
    });
    expect(params.get("pageSize")).toBe("10000");
    expect(params.get("enrichRealized")).toBe("0");
  });

  it("parses multi-type filters with legacy single param fallback", () => {
    expect(
      parseLogbookTypesFromSearchParams({
        types: "buy,sell,invalid",
        transactionType: "dividend",
      }),
    ).toEqual(["buy", "sell"]);
    expect(
      parseLogbookTypesFromSearchParams({
        transactionType: "dividend",
      }),
    ).toEqual(["dividend"]);
    expect(parseLogbookTypesFromSearchParams({})).toEqual([]);
  });

  it("maps transaction types to badge classes", () => {
    expect(logbookTypeBadgeClass("buy")).toContain("--tx-buy");
    expect(logbookTypeBadgeClass("sell")).toContain("--tx-sell");
    expect(logbookTypeBadgeClass("opening_balance")).toContain(
      "muted-foreground",
    );
    expect(logbookTypeBadgeClass("stock_split")).toContain("muted-foreground");
    expect(logbookTypeBadgeClass("transfer_in")).toContain("muted-foreground");
    expect(logbookTypeBadgeClass("fee")).toContain("muted-foreground");
  });

  it("exposes stable type filter options", () => {
    expect(LOGBOOK_TYPE_FILTER_OPTIONS[0]?.value).toBe("all");
    expect(
      LOGBOOK_TYPE_FILTER_OPTIONS.some((o) => o.value === "dividend"),
    ).toBe(true);
  });

  it("parses valid transaction ids from deep links", () => {
    const id = "00000000-0000-4000-8000-000000000001";
    expect(parseLogbookTransactionId(id)).toBe(id);
    expect(parseLogbookTransactionId(`  ${id}  `)).toBe(id);
    expect(parseLogbookTransactionId("not-a-uuid")).toBeUndefined();
    expect(parseLogbookTransactionId(null)).toBeUndefined();
  });

  it("builds transaction deep links with optional account filter", () => {
    const id = "00000000-0000-4000-8000-000000000099";
    const accountId = "00000000-0000-4000-8000-000000000001";
    expect(buildLogbookTransactionHref({ transactionId: id })).toBe(
      `/log?transaction=${id}`,
    );
    expect(buildLogbookTransactionHref({ transactionId: id, accountId })).toBe(
      `/log?transaction=${id}&accounts=${accountId}`,
    );
    expect(
      buildLogbookTransactionHref({
        transactionId: id,
        accountId,
        symbol: "A2JEXP",
        transactionDate: "2026-04-08",
      }),
    ).toBe(
      `/log?transaction=${id}&accounts=${accountId}&query=A2JEXP&years=2026`,
    );
  });

  it("builds list filter deep links without page/sort noise", () => {
    expect(buildLogbookFilterHref()).toBe("/log");
    expect(
      buildLogbookFilterHref({
        yearFilters: [2024],
        typeFilters: [...LOGBOOK_REALIZED_EXIT_TYPE_FILTERS],
      }),
    ).toBe("/log?years=2024&types=sell%2Ctransfer_out");
    const accountId = "00000000-0000-4000-8000-000000000001";
    expect(
      buildLogbookFilterHref({
        accountFilters: [accountId],
        query: "  AAPL ",
      }),
    ).toBe(`/log?query=AAPL&accounts=${accountId}`);
    expect(
      buildLogbookFilterHref({
        yearFilters: [1800, 2024],
        typeFilters: ["sell", "not_a_type", "transfer_out"],
      }),
    ).toBe("/log?years=2024&types=sell%2Ctransfer_out");
  });

  it("does not inject account filters when stripping transaction deep links", async () => {
    const { syncLogbookTransactionDeepLinkParams } = await import(
      "@/lib/captain/reports/logbook-table-shared"
    );
    const params = new URLSearchParams({
      transaction: "00000000-0000-4000-8000-000000000099",
    });
    syncLogbookTransactionDeepLinkParams(params, {
      symbol: "A2JEXP",
      transactionDate: "2026-04-08",
      accountId: "acct-1",
    });
    expect(params.get("transaction")).toBeNull();
    expect(params.get("query")).toBe("A2JEXP");
    expect(params.get("years")).toBe("2026");
    expect(params.has("accounts")).toBe(false);
  });

  it("preserves list filters when stripping transaction deep links", async () => {
    const { syncLogbookTransactionDeepLinkParams } = await import(
      "@/lib/captain/reports/logbook-table-shared"
    );
    const params = new URLSearchParams({
      transaction: "00000000-0000-4000-8000-000000000099",
      accounts: "acct-1",
    });
    syncLogbookTransactionDeepLinkParams(params, {
      symbol: "A2JEXP",
      transactionDate: "2026-04-08",
      accountId: "acct-1",
    });
    expect(params.get("transaction")).toBeNull();
    expect(params.get("query")).toBe("A2JEXP");
    expect(params.get("years")).toBe("2026");
    expect(params.get("accounts")).toBe("acct-1");
  });

  it("escapes transaction ids in row selectors", () => {
    const id = '00000000-0000-4000-8000-0000000000"01';
    expect(logbookTransactionRowSelector(id)).toBe(
      `[data-logbook-transaction="00000000-0000-4000-8000-0000000000\\"01"]`,
    );
  });

  it("computes replay-aware ticker nets for optimistic split patches", () => {
    const accountId = "00000000-0000-4000-8000-000000000001";
    const buy = {
      id: "tx-buy",
      transactionDate: "2026-01-01",
      transactionType: "buy",
      symbol: "A2JEXP",
      name: "BOOKING",
      quantity: 5,
      price: 100,
      amountEur: 500,
      fee: null,
      tax: null,
      currency: "EUR",
      accountId,
      accountName: "Depot",
      accountColor: null,
      exchange: null,
      notes: null,
    };
    const split = {
      ...buy,
      id: "tx-split",
      transactionDate: "2026-04-08",
      transactionType: "stock_split",
      quantity: 125,
      amountEur: 0,
      notes: "stock_split:5:125",
    };

    const sibling = {
      ...buy,
      id: "tx-aapl",
      symbol: "AAPL",
      name: "Apple",
      quantity: 10,
      amountEur: 1500,
    };

    const replayNet = buildOptimisticReplayNetBySymbol(
      [buy, sibling],
      { op: "upsert", row: split },
      {},
    );

    expect(replayNet).toEqual({ A2JEXP: 125 });

    expect(
      buildOptimisticReplayNetBySymbol(
        [buy, split, sibling],
        { op: "upsert", row: sibling },
        {},
      ),
    ).toBeUndefined();
  });

  it("resolves opening provenance only for opening_balance rows", () => {
    expect(
      resolveLogbookOpeningProvenance({
        transactionType: "buy",
        hasImportHash: true,
      }),
    ).toBeNull();
    expect(
      resolveLogbookOpeningProvenance({
        transactionType: "opening_balance",
        hasImportHash: true,
      }),
    ).toBe("import");
    expect(
      resolveLogbookOpeningProvenance({
        transactionType: "opening_balance",
        hasImportHash: false,
      }),
    ).toBe("manual");
    expect(
      resolveLogbookOpeningProvenance({
        transactionType: "opening_balance",
      }),
    ).toBe("manual");
  });
});
