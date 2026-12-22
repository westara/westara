import { describe, expect, it } from "vitest";
import type { LogbookPositionEvent } from "@/lib/captain/fleet/holdings-from-logbook-shared";
import { computePositionFromEvents } from "@/lib/captain/fleet/holdings-from-logbook-shared";

function event(
  partial: Partial<LogbookPositionEvent> &
    Pick<LogbookPositionEvent, "transactionType" | "quantity">,
): LogbookPositionEvent {
  return {
    price: null,
    amountEur: 0,
    transactionDate: "2024-01-01",
    ...partial,
  };
}

/**
 * Invented book: one lot sold in full, then three falling buys, two partial
 * sells and a late buy. amountEur = Kurswert (gross), fee separate, so the unit
 * base is (amount + fee) / qty.
 * FIFO leaves 50 × 50.25 + 50 × 40.20 + 40 × 45.225 = 6,331.50 for 140 shares.
 */
function partialSellEvents(): LogbookPositionEvent[] {
  return [
    event({
      transactionType: "buy",
      quantity: 10,
      price: 300,
      amountEur: 3000,
      fee: 15,
      feeBase: 15,
      transactionDate: "2016-02-01",
    }),
    event({
      transactionType: "sell",
      quantity: 10,
      price: 400,
      amountEur: -4000,
      fee: 20,
      feeBase: 20,
      transactionDate: "2021-05-03",
    }),
    event({
      transactionType: "buy",
      quantity: 100,
      price: 60,
      amountEur: 6000,
      fee: 30,
      feeBase: 30,
      transactionDate: "2022-06-01",
    }),
    event({
      transactionType: "buy",
      quantity: 100,
      price: 50,
      amountEur: 5000,
      fee: 25,
      feeBase: 25,
      transactionDate: "2022-11-01",
    }),
    event({
      transactionType: "buy",
      quantity: 50,
      price: 40,
      amountEur: 2000,
      fee: 10,
      feeBase: 10,
      transactionDate: "2023-02-01",
    }),
    event({
      transactionType: "sell",
      quantity: 120,
      price: 80,
      amountEur: -9600,
      fee: 40,
      feeBase: 40,
      tax: 300,
      transactionDate: "2024-03-01",
    }),
    event({
      transactionType: "buy",
      quantity: 40,
      price: 45,
      amountEur: 1800,
      fee: 9,
      feeBase: 9,
      transactionDate: "2025-04-01",
    }),
    event({
      transactionType: "sell",
      quantity: 30,
      price: 100,
      amountEur: -3000,
      fee: 15,
      feeBase: 15,
      tax: 100,
      transactionDate: "2025-09-01",
    }),
  ];
}

describe("FIFO cost basis (fleet projection)", () => {
  it("keeps the newest lots for the remaining 140 shares", () => {
    const position = computePositionFromEvents(partialSellEvents(), "fifo");
    expect(position.quantity).toBe(140);
    expect(position.avgCostBase).toBeCloseTo(45.225, 3);
    expect((position.avgCostBase ?? 0) * position.quantity).toBeCloseTo(
      6_331.5,
      1,
    );
  });

  it("average cost remains higher than FIFO for the same book", () => {
    const events = partialSellEvents();
    const fifo = computePositionFromEvents(events, "fifo");
    const average = computePositionFromEvents(events, "average");
    expect(average.quantity).toBe(140);
    expect(average.avgCostBase ?? 0).toBeGreaterThan(fifo.avgCostBase ?? 0);
    expect((average.avgCostBase ?? 0) * average.quantity).toBeCloseTo(
      7_084.66,
      0,
    );
  });

  it("FIFO sells consume oldest lots first", () => {
    const position = computePositionFromEvents(
      [
        event({
          transactionType: "buy",
          quantity: 10,
          price: 100,
          amountEur: 1000,
          fee: 0,
          transactionDate: "2024-01-01",
        }),
        event({
          transactionType: "buy",
          quantity: 10,
          price: 200,
          amountEur: 2000,
          fee: 0,
          transactionDate: "2024-02-01",
        }),
        event({
          transactionType: "sell",
          quantity: 10,
          price: 150,
          amountEur: -1500,
          transactionDate: "2024-03-01",
        }),
      ],
      "fifo",
    );
    expect(position.quantity).toBe(10);
    expect(position.avgCost).toBeCloseTo(200);
    expect(position.avgCostBase).toBeCloseTo(200);
  });

  it("does not double-count Spesen when amountEur is Abrechnungsbetrag", () => {
    // 30 × 300 = 9,000 Kurswert; fee 45 → settle 9,045
    const position = computePositionFromEvents(
      [
        event({
          transactionType: "buy",
          quantity: 30,
          price: 300,
          amountEur: 9_045,
          fee: 45,
          feeBase: 45,
          transactionDate: "2024-06-01",
        }),
      ],
      "fifo",
    );
    expect(position.quantity).toBe(30);
    expect(position.avgCostBase).toBeCloseTo(9_045 / 30, 4);
    expect((position.avgCostBase ?? 0) * position.quantity).toBeCloseTo(
      9_045,
      2,
    );
  });

  it("folds fee once when amountEur is Kurswert (gross)", () => {
    // 80 × 75 = 6000; + fee 30
    const position = computePositionFromEvents(
      [
        event({
          transactionType: "buy",
          quantity: 80,
          price: 75,
          amountEur: 6000,
          fee: 30,
          feeBase: 30,
          transactionDate: "2024-06-01",
        }),
      ],
      "fifo",
    );
    expect(position.avgCostBase).toBeCloseTo(6030 / 80, 4);
  });
});

describe("applyFifoDecreaseWithBasis", () => {
  it("consumes oldest lot cost for partial sell", async () => {
    const { applyFifoDecreaseWithBasis, applyFifoIncrease } = await import(
      "@/lib/captain/ledger/fifo-cost"
    );
    let position = applyFifoIncrease(
      { quantity: 0, avgCost: null, avgCostBase: null, lots: [] },
      {
        price: 100,
        amountEur: 1000,
        fee: 0,
        transactionDate: "2024-01-01",
      },
      10,
    );
    position = applyFifoIncrease(
      position,
      {
        price: 200,
        amountEur: 2000,
        fee: 0,
        transactionDate: "2024-02-01",
      },
      10,
    );

    const sold = applyFifoDecreaseWithBasis(position, 10);
    expect(sold.quantitySold).toBe(10);
    expect(sold.costBasisSoldBase).toBeCloseTo(1000);
    expect(sold.openDate).toBe("2024-01-01");
    expect(sold.position.quantity).toBe(10);
    expect(sold.position.avgCostBase).toBeCloseTo(200);
  });

  it("does not invent avgCostBase when any open lot lacks base cost", async () => {
    const { applyFifoIncrease } = await import(
      "@/lib/captain/ledger/fifo-cost"
    );
    let position = applyFifoIncrease(
      { quantity: 0, avgCost: null, avgCostBase: null, lots: [] },
      {
        price: 100,
        amountEur: 1000,
        fee: 0,
        transactionDate: "2024-01-01",
      },
      10,
    );
    // Incomplete row: no price / amountEur → unitCostBase null
    position = applyFifoIncrease(
      position,
      {
        price: null,
        amountEur: Number.NaN,
        fee: 0,
        transactionDate: "2024-02-01",
      },
      5,
    );
    expect(position.quantity).toBe(15);
    expect(position.avgCostBase).toBeNull();
  });
});
