import { describe, expect, it } from "vitest";

import {
  areLogbookRowsContiguousBySymbol,
  buildLogbookGroupedMobileBlocks,
  buildLogbookGroupedSegments,
} from "@/lib/captain/reports/logbook-group-shared";
import type {
  LogbookRow,
  LogbookSymbolTotals,
} from "@/lib/captain/reports/logbook-shared";

const sampleRow = (
  overrides: Partial<LogbookRow> & Pick<LogbookRow, "id" | "symbol">,
): LogbookRow => ({
  transactionDate: "2024-06-01",
  transactionType: "buy",
  name: "Apple Inc.",
  quantity: 10,
  price: 100,
  amountEur: 1000,
  fee: 1,
  tax: 0,
  currency: "EUR",
  accountId: "acc-1",
  accountName: "Broker",
  accountColor: null,
  exchange: null,
  notes: null,
  ...overrides,
});

const symbolTotals = (symbol: string, count: number): LogbookSymbolTotals => ({
  symbol,
  name: `${symbol} Name`,
  count,
  totalQuantity: count,
  totalFee: count,
  totalTax: 0,
  totalAmountEur: count * 100,
  byType: [
    {
      transactionType: "buy",
      count,
      totalQuantity: count,
      totalFee: count,
      totalTax: 0,
      totalAmountEur: count * 100,
      quantityCurrencies: ["EUR"],
      quantityUnit: "shares" as const,
      quantityByCurrency: [],
    },
  ],
});

describe("buildLogbookGroupedSegments", () => {
  it("groups contiguous rows and marks complete symbols", () => {
    const pageRows = [
      sampleRow({ id: "1", symbol: "AAPL" }),
      sampleRow({ id: "2", symbol: "AAPL" }),
      sampleRow({ id: "3", symbol: "MSFT" }),
    ];
    const totals = new Map([
      ["AAPL", symbolTotals("AAPL", 2)],
      ["MSFT", symbolTotals("MSFT", 1)],
    ]);

    const { segments, nextPriorSymbolCounts } = buildLogbookGroupedSegments(
      pageRows,
      totals,
      { priorSymbolCounts: new Map() },
    );

    expect(segments.map((segment) => segment.kind)).toEqual([
      "header",
      "row",
      "row",
      "symbol_footer",
      "header",
      "row",
      "symbol_footer",
    ]);
    const aaplFooter = segments.find(
      (
        segment,
      ): segment is Extract<typeof segment, { kind: "symbol_footer" }> =>
        segment.kind === "symbol_footer" && segment.symbol === "AAPL",
    );
    expect(aaplFooter?.complete).toBe(true);
    expect(nextPriorSymbolCounts.size).toBe(0);
  });

  it("marks incomplete symbols that continue on the next page", () => {
    const pageRows = [
      sampleRow({ id: "1", symbol: "MSTR" }),
      sampleRow({ id: "2", symbol: "MSTR" }),
    ];
    const totals = new Map([["MSTR", symbolTotals("MSTR", 5)]]);

    const { segments, nextPriorSymbolCounts } = buildLogbookGroupedSegments(
      pageRows,
      totals,
      { priorSymbolCounts: new Map() },
    );

    const footer = segments.find(
      (
        segment,
      ): segment is Extract<typeof segment, { kind: "symbol_footer" }> =>
        segment.kind === "symbol_footer" && segment.symbol === "MSTR",
    );
    expect(footer?.complete).toBe(false);
    expect(nextPriorSymbolCounts.get("MSTR")).toBe(2);
  });

  it("shows continued headers when prior page rows exist", () => {
    const pageRows = [sampleRow({ id: "3", symbol: "MSTR" })];
    const totals = new Map([["MSTR", symbolTotals("MSTR", 5)]]);

    const { segments } = buildLogbookGroupedSegments(pageRows, totals, {
      priorSymbolCounts: new Map([["MSTR", 2]]),
    });

    const header = segments.find((segment) => segment.kind === "header");
    expect(header?.continued).toBe(true);
    const footer = segments.find(
      (
        segment,
      ): segment is Extract<typeof segment, { kind: "symbol_footer" }> =>
        segment.kind === "symbol_footer",
    );
    expect(footer?.complete).toBe(false);
  });

  it("completes a continued symbol when cumulative count reaches total", () => {
    const pageRows = [
      sampleRow({ id: "3", symbol: "MSTR" }),
      sampleRow({ id: "4", symbol: "MSTR" }),
      sampleRow({ id: "5", symbol: "MSTR" }),
    ];
    const totals = new Map([["MSTR", symbolTotals("MSTR", 5)]]);

    const { segments, nextPriorSymbolCounts } = buildLogbookGroupedSegments(
      pageRows,
      totals,
      { priorSymbolCounts: new Map([["MSTR", 2]]) },
    );

    const footer = segments.find(
      (
        segment,
      ): segment is Extract<typeof segment, { kind: "symbol_footer" }> =>
        segment.kind === "symbol_footer",
    );
    expect(footer?.complete).toBe(true);
    expect(nextPriorSymbolCounts.size).toBe(0);
  });
});

describe("buildLogbookGroupedMobileBlocks", () => {
  it("returns symbol blocks with rows and completion state", () => {
    const pageRows = [
      sampleRow({ id: "1", symbol: "AAPL" }),
      sampleRow({ id: "2", symbol: "MSFT" }),
    ];
    const totals = new Map([
      ["AAPL", symbolTotals("AAPL", 1)],
      ["MSFT", symbolTotals("MSFT", 1)],
    ]);

    const blocks = buildLogbookGroupedMobileBlocks(pageRows, totals, {
      priorSymbolCounts: new Map(),
    });

    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.rows).toHaveLength(1);
    expect(blocks[0]?.complete).toBe(true);
    expect(blocks[1]?.symbol).toBe("MSFT");
  });
});

describe("areLogbookRowsContiguousBySymbol", () => {
  it("accepts a single symbol run", () => {
    const rows = [
      sampleRow({ id: "1", symbol: "AAPL" }),
      sampleRow({ id: "2", symbol: "AAPL" }),
    ];
    expect(areLogbookRowsContiguousBySymbol(rows)).toBe(true);
  });

  it("accepts multiple symbols each in one run", () => {
    const rows = [
      sampleRow({ id: "1", symbol: "AAPL" }),
      sampleRow({ id: "2", symbol: "MSFT" }),
      sampleRow({ id: "3", symbol: "TSLA" }),
    ];
    expect(areLogbookRowsContiguousBySymbol(rows)).toBe(true);
  });

  it("rejects interleaved symbols (date-sorted page with grouping on)", () => {
    const rows = [
      sampleRow({ id: "1", symbol: "MSTR" }),
      sampleRow({ id: "2", symbol: "AAPL" }),
      sampleRow({ id: "3", symbol: "MSTR" }),
    ];
    expect(areLogbookRowsContiguousBySymbol(rows)).toBe(false);
  });
});
