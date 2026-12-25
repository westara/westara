import { describe, expect, it } from "vitest";
import type { ParsedTransaction } from "@/lib/captain/core/types";
import { computePositionFromEvents } from "@/lib/captain/fleet/holdings-from-logbook-shared";
import {
  applyStockSplitToPosition,
  collapseStockSplitPairsInTransactions,
  detectStockSplitRatio,
  findStockSplitPairs,
  formatStockSplitNotes,
  formatStockSplitQty,
  formatStockSplitQuantityDisplay,
  formatStockSplitRatioLabel,
  ledgerEventSortKey,
  normalizeLedgerEventsForReplay,
  parseStockSplitNotes,
  validateStockSplitTransaction,
} from "@/lib/captain/ledger/stock-split-shared";
import { computeRealizedSlicesFromEvents } from "@/lib/captain/reports/realized-from-logbook-shared";

function tx(
  partial: Partial<ParsedTransaction> &
    Pick<ParsedTransaction, "row" | "transactionType" | "quantity">,
): ParsedTransaction {
  return {
    accountName: "Depot",
    symbol: "A2JEXP",
    amount: 100,
    amountEur: 100,
    currency: "EUR",
    fxRate: 1,
    transactionDate: "2026-04-08",
    importHash: `hash-${partial.row}`,
    ...partial,
  };
}

describe("detectStockSplitRatio", () => {
  it("detects a forward 25:1 split", () => {
    expect(detectStockSplitRatio(5, 125)).toEqual({ fromQty: 5, toQty: 125 });
  });

  it("detects a reverse 1:25 split", () => {
    expect(detectStockSplitRatio(125, 5)).toEqual({ fromQty: 125, toQty: 5 });
  });

  it("rejects non-integer ratios", () => {
    expect(detectStockSplitRatio(5, 126)).toBeNull();
  });
});

describe("collapseStockSplitPairsInTransactions", () => {
  it("collapses transfer out/in into one stock_split row", () => {
    const { transactions, collapsedCount, absorbedRows } =
      collapseStockSplitPairsInTransactions([
        tx({
          row: 10,
          transactionType: "transfer_out",
          quantity: 5,
          amount: 750.24,
          amountEur: 750.24,
        }),
        tx({
          row: 11,
          transactionType: "transfer_in",
          quantity: 125,
          amount: 750.24,
          amountEur: 750.24,
        }),
      ]);

    expect(collapsedCount).toBe(1);
    expect(absorbedRows).toEqual(new Set([10, 11]));
    expect(transactions).toHaveLength(1);
    expect(transactions[0]?.transactionType).toBe("stock_split");
    expect(transactions[0]?.quantity).toBe(125);
    expect(transactions[0]?.amountEur).toBe(0);
    expect(transactions[0]?.notes).toBe(formatStockSplitNotes(5, 125));
  });
});

describe("normalizeLedgerEventsForReplay", () => {
  it("preserves cost basis and quantity for Booking-style split replay", () => {
    const events = normalizeLedgerEventsForReplay([
      {
        transactionType: "buy",
        quantity: 5,
        price: 2000,
        amountEur: 10000,
        transactionDate: "2024-01-01",
      },
      {
        transactionType: "transfer_out",
        quantity: 5,
        price: null,
        amountEur: 750.24,
        transactionDate: "2026-04-08",
        createdAt: "2026-07-06T12:57:14.415Z",
      },
      {
        transactionType: "transfer_in",
        quantity: 125,
        price: null,
        amountEur: 750.24,
        transactionDate: "2026-04-08",
        createdAt: "2026-07-06T12:57:14.415Z",
      },
    ]);

    const position = computePositionFromEvents(events);
    expect(position.quantity).toBe(125);
    expect(position.avgCost).toBeCloseTo(80, 2);

    const slices = computeRealizedSlicesFromEvents(events);
    expect(slices.some((slice) => slice.sellDate === "2026-04-08")).toBe(false);
  });

  it("sorts Date-backed transactionDate values chronologically", () => {
    const earlyDate = new Date("2020-03-24T00:00:00.000Z");
    const lateDate = new Date("2026-04-08T00:00:00.000Z");
    const early = {
      transactionType: "buy",
      quantity: 5,
      price: 100,
      amountEur: 500,
      transactionDate: earlyDate as unknown as string,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    const late = {
      transactionType: "stock_split",
      quantity: 125,
      price: null,
      amountEur: 0,
      transactionDate: lateDate as unknown as string,
      createdAt: "2026-07-06T00:00:00.000Z",
      notes: formatStockSplitNotes(5, 125),
    };

    expect(
      ledgerEventSortKey(early).localeCompare(ledgerEventSortKey(late)),
    ).toBeLessThan(0);
  });

  it("orders unpaired transfer_in before transfer_out on identical timestamps", () => {
    const out = {
      transactionType: "transfer_out",
      quantity: 1,
      price: null,
      amountEur: 0,
      transactionDate: "2026-04-08",
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    const inn = {
      transactionType: "transfer_in",
      quantity: 2,
      price: null,
      amountEur: 0,
      transactionDate: "2026-04-08",
      createdAt: "2026-01-01T00:00:00.000Z",
    };

    expect(
      ledgerEventSortKey(inn).localeCompare(ledgerEventSortKey(out)),
    ).toBeLessThan(0);
  });
});

describe("applyStockSplitToPosition", () => {
  it("multiplies quantity and divides average cost", () => {
    const next = applyStockSplitToPosition(
      { quantity: 5, avgCost: 2500, avgCostBase: 2500 },
      { fromQty: 5, toQty: 125 },
    );
    expect(next.quantity).toBe(125);
    expect(next.avgCost).toBeCloseTo(100);
  });
});

describe("validateStockSplitTransaction", () => {
  it("accepts valid split rows", () => {
    const result = validateStockSplitTransaction({
      quantity: 125,
      notes: "stock_split:5:125",
      amountEur: 0,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ratio).toEqual({ fromQty: 5, toQty: 125 });
  });

  it("rejects missing or equal-ratio notes", () => {
    expect(
      validateStockSplitTransaction({
        quantity: 125,
        notes: "manual split",
        amountEur: 0,
      }),
    ).toEqual({ ok: false, code: "INVALID_STOCK_SPLIT_NOTES" });
    expect(
      validateStockSplitTransaction({
        quantity: 5,
        notes: "stock_split:5:5",
        amountEur: 0,
      }),
    ).toEqual({ ok: false, code: "INVALID_STOCK_SPLIT_NOTES" });
  });

  it("rejects quantity mismatch and non-zero amount", () => {
    expect(
      validateStockSplitTransaction({
        quantity: 5,
        notes: "stock_split:5:125",
        amountEur: 0,
      }),
    ).toEqual({ ok: false, code: "INVALID_STOCK_SPLIT_QTY" });
    expect(
      validateStockSplitTransaction({
        quantity: 125,
        notes: "stock_split:5:125",
        amountEur: 10,
      }),
    ).toEqual({ ok: false, code: "INVALID_STOCK_SPLIT_AMOUNT" });
  });
});

describe("display helpers", () => {
  it("formats split labels for UI", () => {
    expect(formatStockSplitRatioLabel(5, 125)).toBe("25:1 split");
    expect(
      formatStockSplitQuantityDisplay({ notes: "stock_split:5:125" }),
    ).toBe("5 → 125");
    expect(formatStockSplitQty(1.5, "en-DE")).toMatch(/1\.5/);
    expect(formatStockSplitQty(1.5, "en-US")).toMatch(/1\.5/);
    expect(parseStockSplitNotes("stock_split:5:125")).toEqual({
      fromQty: 5,
      toQty: 125,
    });
  });
});

describe("findStockSplitPairs", () => {
  it("requires matching reference amounts when both are present", () => {
    const pairs = findStockSplitPairs({
      legs: [
        {
          transactionType: "transfer_out",
          transactionDate: "2026-04-08",
          symbol: "A2JEXP",
          quantity: 5,
          amountEur: 750,
        },
        {
          transactionType: "transfer_in",
          transactionDate: "2026-04-08",
          symbol: "A2JEXP",
          quantity: 125,
          amountEur: 900,
        },
      ],
      accountKey: () => "depot",
    });
    expect(pairs).toHaveLength(0);
  });
});
