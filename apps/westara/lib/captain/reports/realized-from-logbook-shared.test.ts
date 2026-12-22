import { describe, expect, it } from "vitest";

import {
  computeRealizedPnlByEventId,
  computeRealizedSlicesFromEvents,
  previewRealizedSellFromHistory,
  type RealizedSellEvent,
  summarizeRealizedSlices,
} from "@/lib/captain/reports/realized-from-logbook-shared";

function event(
  partial: Partial<RealizedSellEvent> &
    Pick<RealizedSellEvent, "transactionType" | "quantity">,
): RealizedSellEvent {
  return {
    price: null,
    amountEur: 0,
    transactionDate: "2024-01-01",
    ...partial,
  };
}

describe("computeRealizedSlicesFromEvents", () => {
  it("realizes P&L on a partial sell while the position stays open", () => {
    const slices = computeRealizedSlicesFromEvents([
      event({
        transactionType: "buy",
        quantity: 10,
        price: 100,
        amountEur: 1000,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "sell",
        quantity: 4,
        price: 120,
        amountEur: -480,
        transactionDate: "2024-06-01",
      }),
    ]);

    expect(slices).toHaveLength(1);
    expect(slices[0]?.quantity).toBe(4);
    expect(slices[0]?.grossRealizedPnl).toBeCloseTo(80);
    expect(slices[0]?.sellDate).toBe("2024-06-01");
  });

  it("emits one slice per sell across partial and final exit", () => {
    const slices = computeRealizedSlicesFromEvents([
      event({
        transactionType: "buy",
        quantity: 10,
        price: 50,
        amountEur: 500,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "sell",
        quantity: 4,
        price: 60,
        amountEur: -240,
        transactionDate: "2024-03-01",
      }),
      event({
        transactionType: "sell",
        quantity: 6,
        price: 55,
        amountEur: -330,
        transactionDate: "2024-09-01",
      }),
    ]);

    expect(slices).toHaveLength(2);
    expect(slices[0]?.grossRealizedPnl).toBeCloseTo(40);
    expect(slices[1]?.grossRealizedPnl).toBeCloseTo(30);
    const totals = summarizeRealizedSlices(slices);
    expect(totals.totalGrossPnl).toBeCloseTo(70);
    expect(totals.totalNetPnl).toBeCloseTo(70);
    expect(totals.grossPct).toBeCloseTo(14);
    expect(totals.netPct).toBeCloseTo(14);
  });

  it("starts a new cost basis round after a full exit then rebuy", () => {
    const slices = computeRealizedSlicesFromEvents([
      event({
        transactionType: "buy",
        quantity: 5,
        price: 10,
        amountEur: 50,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "sell",
        quantity: 5,
        price: 12,
        amountEur: -60,
        transactionDate: "2024-02-01",
      }),
      event({
        transactionType: "buy",
        quantity: 3,
        price: 20,
        amountEur: 60,
        transactionDate: "2024-03-01",
      }),
      event({
        transactionType: "sell",
        quantity: 1,
        price: 25,
        amountEur: -25,
        transactionDate: "2024-04-01",
      }),
    ]);

    expect(slices).toHaveLength(2);
    expect(slices[0]?.grossRealizedPnl).toBeCloseTo(10);
    expect(slices[1]?.grossRealizedPnl).toBeCloseTo(5);
  });

  it("subtracts sell fees and tax from net realized on each slice", () => {
    const slices = computeRealizedSlicesFromEvents([
      event({
        transactionType: "buy",
        quantity: 2,
        price: 40,
        amountEur: 80,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "sell",
        quantity: 2,
        price: 50,
        amountEur: -100,
        fee: 2,
        feeBase: 2,
        tax: 5,
        taxBase: 5,
        transactionDate: "2024-02-01",
      }),
    ]);

    expect(slices[0]?.grossRealizedPnl).toBeCloseTo(20);
    expect(slices[0]?.netRealizedPnl).toBeCloseTo(13);
  });

  it("ignores native fee when feeBase is null (FX-safe)", () => {
    const slices = computeRealizedSlicesFromEvents([
      event({
        transactionType: "buy",
        quantity: 10,
        amountEur: 1000,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "sell",
        quantity: 10,
        amountEur: -1200,
        fee: 50, // native USD — must not hit net EUR
        feeBase: null,
        transactionDate: "2024-06-01",
      }),
    ]);
    expect(slices[0]?.grossRealizedPnl).toBeCloseTo(200);
    expect(slices[0]?.netRealizedPnl).toBeCloseTo(200);
  });

  it("maps slices by event id when ids are present", () => {
    const byId = computeRealizedPnlByEventId([
      event({
        id: "buy-1",
        transactionType: "buy",
        quantity: 10,
        price: 100,
        amountEur: 1000,
        transactionDate: "2024-01-01",
      }),
      event({
        id: "sell-1",
        transactionType: "sell",
        quantity: 4,
        price: 120,
        amountEur: -480,
        transactionDate: "2024-06-01",
      }),
    ]);

    expect(byId.get("sell-1")?.grossRealizedPnl).toBeCloseTo(80);
    expect(byId.get("sell-1")?.eventId).toBe("sell-1");
    expect(byId.has("buy-1")).toBe(false);
  });

  it("does not realize watch-only transfer_out but still consumes lots", () => {
    const txid = "ab".repeat(32);
    const slices = computeRealizedSlicesFromEvents([
      event({
        transactionType: "buy",
        quantity: 1,
        amountEur: 95000,
        transactionDate: "2025-01-01",
      }),
      event({
        id: "watch-out",
        transactionType: "transfer_out",
        quantity: 0.5,
        amountEur: -28000,
        transactionDate: "2026-08-09",
        externalRef: `btc:${txid}:out`,
      }),
      event({
        id: "real-sell",
        transactionType: "sell",
        quantity: 0.5,
        amountEur: -28000,
        transactionDate: "2026-08-10",
      }),
    ]);

    expect(slices).toHaveLength(1);
    expect(slices[0]?.eventId).toBe("real-sell");
    expect(slices[0]?.quantity).toBeCloseTo(0.5);
    expect(slices[0]?.costBasisSold).toBeCloseTo(47500);
  });

  it("still realizes a manual transfer_out without a watch ref", () => {
    const slices = computeRealizedSlicesFromEvents([
      event({
        transactionType: "buy",
        quantity: 1,
        amountEur: 100,
        transactionDate: "2025-01-01",
      }),
      event({
        id: "manual-out",
        transactionType: "transfer_out",
        quantity: 1,
        amountEur: -80,
        transactionDate: "2026-08-09",
      }),
    ]);
    expect(slices).toHaveLength(1);
    expect(slices[0]?.eventId).toBe("manual-out");
    expect(slices[0]?.grossRealizedPnl).toBeCloseTo(-20);
  });
});

describe("previewRealizedSellFromHistory", () => {
  it("estimates live sell P&L from prior buys", () => {
    const result = previewRealizedSellFromHistory(
      [
        event({
          id: "buy-1",
          transactionType: "buy",
          quantity: 10,
          price: 100,
          amountEur: 1000,
          transactionDate: "2024-01-01",
        }),
      ],
      {
        quantity: 4,
        amountEur: 480,
        fee: 0,
        tax: 0,
        transactionDate: "2024-06-01",
      },
    );

    expect(result.slice?.grossRealizedPnl).toBeCloseTo(80);
    expect(result.slice?.netRealizedPnl).toBeCloseTo(80);
    expect(result.slice?.netRealizedPct).toBeCloseTo(20);
    expect(result.clipped).toBe(false);
    expect(result.openQty).toBe(10);
  });

  it("excludes the edited sell from history before re-previewing", () => {
    const history = [
      event({
        id: "buy-1",
        transactionType: "buy",
        quantity: 10,
        price: 50,
        amountEur: 500,
        transactionDate: "2024-01-01",
      }),
      event({
        id: "sell-1",
        transactionType: "sell",
        quantity: 4,
        price: 60,
        amountEur: -240,
        transactionDate: "2024-03-01",
      }),
    ];

    const result = previewRealizedSellFromHistory(history, {
      excludeEventId: "sell-1",
      quantity: 4,
      amountEur: 280,
      transactionDate: "2024-03-01",
    });

    // Avg cost 50; proceeds 280 → gross +80
    expect(result.slice?.grossRealizedPnl).toBeCloseTo(80);
  });

  it("returns empty slice when no open lot exists", () => {
    const result = previewRealizedSellFromHistory([], {
      quantity: 2,
      amountEur: 100,
      transactionDate: "2024-01-01",
    });
    expect(result.slice).toBeNull();
    expect(result.openQty).toBe(0);
    expect(result.basisUnknown).toBe(false);
    expect(result.noLotsAsOfDate).toBe(true);
  });

  it("flags clipped exits when qty exceeds open lots", () => {
    const result = previewRealizedSellFromHistory(
      [
        event({
          id: "buy-1",
          transactionType: "buy",
          quantity: 2,
          price: 100,
          amountEur: 200,
          transactionDate: "2024-01-01",
        }),
      ],
      {
        quantity: 10,
        amountEur: 1200,
        transactionDate: "2024-06-01",
      },
    );
    expect(result.clipped).toBe(true);
    expect(result.slice?.quantity).toBe(2);
    expect(result.slice?.requestedQuantity).toBe(10);
  });

  it("treats sell-before-buy as no lots as-of date, not basis unknown", () => {
    const result = previewRealizedSellFromHistory(
      [
        event({
          id: "buy-1",
          transactionType: "buy",
          quantity: 10,
          price: 100,
          amountEur: 1000,
          transactionDate: "2024-06-01",
        }),
      ],
      {
        quantity: 2,
        amountEur: 240,
        transactionDate: "2024-01-01",
      },
    );
    expect(result.slice).toBeNull();
    expect(result.openQty).toBe(0);
    expect(result.noLotsAsOfDate).toBe(true);
    expect(result.basisUnknown).toBe(false);
  });

  it("uses amountEur for cost basis, not native trade price (FX-safe)", () => {
    const slices = computeRealizedSlicesFromEvents([
      event({
        transactionType: "buy",
        quantity: 10,
        price: 200, // USD — must not become EUR cost or fake gross
        amountEur: 1_805, // EUR settlement (includes Spesen)
        fee: 5.5, // native — must not drive base cost
        feeBase: 5,
        transactionDate: "2025-01-10",
      }),
      event({
        transactionType: "sell",
        quantity: 10,
        price: 220,
        amountEur: -1_980,
        fee: 2.2, // native
        feeBase: 2, // EUR
        transactionDate: "2026-03-01",
      }),
    ]);

    expect(slices).toHaveLength(1);
    // Cross-currency: amountEur is settle — do not add feeBase again
    expect(slices[0]?.costBasisSold).toBeCloseTo(1_805);
    expect(slices[0]?.grossRealizedPnl).toBeCloseTo(175);
    // Net uses feeBase (2), not native fee (2.2)
    expect(slices[0]?.netRealizedPnl).toBeCloseTo(173);
  });

  it("opening_balance replaces prior lots (does not stack)", () => {
    const slices = computeRealizedSlicesFromEvents([
      event({
        transactionType: "buy",
        quantity: 10,
        price: 100,
        amountEur: 1000,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "opening_balance",
        quantity: 3,
        price: 50,
        amountEur: 150,
        transactionDate: "2024-02-01",
      }),
      event({
        id: "sell-1",
        transactionType: "sell",
        quantity: 3,
        price: 60,
        amountEur: -180,
        transactionDate: "2024-03-01",
      }),
    ]);

    expect(slices).toHaveLength(1);
    // Cost from opening balance only (3 × 50), not the prior 10-lot book.
    expect(slices[0]?.costBasisSold).toBeCloseTo(150);
    expect(slices[0]?.grossRealizedPnl).toBeCloseTo(30);
  });

  it("FIFO sells oldest lots first (differs from average on partial exit)", () => {
    const events = [
      event({
        transactionType: "buy",
        quantity: 10,
        price: 100,
        amountEur: 1000,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "buy",
        quantity: 10,
        price: 200,
        amountEur: 2000,
        transactionDate: "2024-02-01",
      }),
      event({
        id: "sell-1",
        transactionType: "sell",
        quantity: 10,
        price: 150,
        amountEur: -1500,
        transactionDate: "2024-03-01",
      }),
    ];

    const fifo = computeRealizedSlicesFromEvents(events, "fifo");
    const average = computeRealizedSlicesFromEvents(events, "average");

    expect(fifo[0]?.costBasisSold).toBeCloseTo(1000);
    expect(fifo[0]?.grossRealizedPnl).toBeCloseTo(500);
    expect(fifo[0]?.openDate).toBe("2024-01-01");

    expect(average[0]?.costBasisSold).toBeCloseTo(1500);
    expect(average[0]?.grossRealizedPnl).toBeCloseTo(0);
  });
});
