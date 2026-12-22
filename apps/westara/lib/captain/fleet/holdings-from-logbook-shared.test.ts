import { describe, expect, it } from "vitest";

import {
  computePositionFromEvents,
  type LogbookPositionEvent,
  walkAvgCostAfterEvents,
} from "@/lib/captain/fleet/holdings-from-logbook-shared";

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

describe("computePositionFromEvents", () => {
  it("sums opening balance and buys with weighted average cost", () => {
    const position = computePositionFromEvents([
      event({
        transactionType: "opening_balance",
        quantity: 10,
        price: 100,
        amountEur: 1000,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "buy",
        quantity: 5,
        price: 120,
        amountEur: 600,
        transactionDate: "2024-02-01",
      }),
    ]);

    expect(position.quantity).toBe(15);
    expect(position.avgCost).toBeCloseTo((10 * 100 + 5 * 120) / 15);
  });

  it("reduces quantity on sells without changing average cost", () => {
    const position = computePositionFromEvents([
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
        price: 70,
        amountEur: -280,
        transactionDate: "2024-03-01",
      }),
    ]);

    expect(position.quantity).toBe(6);
    expect(position.avgCost).toBe(50);
  });

  it("returns zero quantity when position is fully sold", () => {
    const position = computePositionFromEvents([
      event({
        transactionType: "buy",
        quantity: 3,
        price: 10,
        amountEur: 30,
      }),
      event({
        transactionType: "sell",
        quantity: 3,
        price: 12,
        amountEur: -36,
        transactionDate: "2024-02-01",
      }),
    ]);

    expect(position.quantity).toBe(0);
    expect(position.avgCost).toBeNull();
  });

  it("replaces balance on opening balance instead of accumulating", () => {
    const position = computePositionFromEvents([
      event({
        transactionType: "opening_balance",
        quantity: 1000,
        price: 1,
        amountEur: 1000,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "transfer_in",
        quantity: 500,
        price: 1,
        amountEur: 500,
        transactionDate: "2024-02-01",
      }),
      event({
        transactionType: "opening_balance",
        quantity: 2000,
        price: 1,
        amountEur: 2000,
        transactionDate: "2024-03-01",
      }),
      event({
        transactionType: "transfer_out",
        quantity: 200,
        price: 1,
        amountEur: 200,
        transactionDate: "2024-04-01",
      }),
    ]);

    expect(position.quantity).toBe(1800);
  });

  it("clears cash when opening balance is zero (statement close)", () => {
    const position = computePositionFromEvents([
      event({
        transactionType: "opening_balance",
        quantity: 1500,
        price: 1,
        amountEur: 1500,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "opening_balance",
        quantity: 0,
        price: 1,
        amountEur: 0,
        transactionDate: "2024-03-31",
      }),
    ]);
    expect(position.quantity).toBe(0);
  });

  it("keeps a signed cash overdraft opening", () => {
    const position = computePositionFromEvents([
      event({
        transactionType: "opening_balance",
        quantity: -420.5,
        price: 1,
        amountEur: 420.5,
        transactionDate: "2026-08-01",
      }),
    ]);
    expect(position.quantity).toBeCloseTo(-420.5);
  });

  it("ignores dividends and fees for quantity", () => {
    const position = computePositionFromEvents([
      event({
        transactionType: "buy",
        quantity: 2,
        price: 40,
        amountEur: 80,
      }),
      event({
        transactionType: "dividend",
        quantity: 1,
        amountEur: 5,
        transactionDate: "2024-02-01",
      }),
      event({
        transactionType: "fee",
        quantity: 1,
        amountEur: 2,
        transactionDate: "2024-03-01",
      }),
    ]);

    expect(position.quantity).toBe(2);
    expect(position.avgCost).toBe(40);
  });

  it("applies a same-day watch-only receive before the spend", () => {
    const stamp = "2026-08-17T20:30:06.576Z";
    const position = computePositionFromEvents([
      event({
        transactionType: "transfer_out",
        quantity: 0.00100153,
        transactionDate: "2025-10-28",
        createdAt: stamp,
      }),
      event({
        transactionType: "transfer_in",
        quantity: 0.00704575,
        transactionDate: "2025-10-28",
        createdAt: stamp,
      }),
    ]);
    expect(position.quantity).toBeCloseTo(0.00604422, 8);
  });
});

describe("walkAvgCostAfterEvents", () => {
  it("steps Einstand on each buy and matches prefix replay", () => {
    const events = [
      event({
        id: "b1",
        transactionType: "buy",
        quantity: 10,
        price: 100,
        amountEur: 1000,
        transactionDate: "2024-01-01",
      }),
      event({
        id: "b2",
        transactionType: "buy",
        quantity: 10,
        price: 200,
        amountEur: 2000,
        transactionDate: "2024-02-01",
      }),
    ];
    const steps = walkAvgCostAfterEvents(events);
    expect(steps).toHaveLength(2);
    expect(steps[0]?.avgCost).toBe(100);
    expect(steps[1]?.avgCost).toBe(150);
    expect(steps[1]?.avgCost).toBe(computePositionFromEvents(events).avgCost);
  });

  it("raises remaining-lot avg after a FIFO sell of the cheap lot", () => {
    const steps = walkAvgCostAfterEvents([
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
        transactionType: "sell",
        quantity: 10,
        price: 220,
        amountEur: -2200,
        transactionDate: "2024-03-01",
      }),
    ]);
    expect(steps[1]?.avgCost).toBe(150);
    expect(steps[2]?.avgCost).toBe(200);
  });

  it("halves Einstand on a 1-for-2 split", () => {
    const steps = walkAvgCostAfterEvents([
      event({
        transactionType: "buy",
        quantity: 10,
        price: 100,
        amountEur: 1000,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "stock_split",
        quantity: 2,
        price: null,
        amountEur: 0,
        notes: "stock_split:1:2",
        transactionDate: "2024-02-01",
      }),
    ]);
    expect(steps[0]?.avgCost).toBe(100);
    expect(steps[1]?.avgCost).toBe(50);
    expect(steps[1]?.quantity).toBe(20);
  });
});
