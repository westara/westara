import { describe, expect, it } from "vitest";

import {
  type ClosedRoundEvent,
  computeClosedRoundsFromEvents,
} from "@/lib/captain/reports/closed-positions-from-logbook-shared";

function event(
  partial: Partial<ClosedRoundEvent> &
    Pick<ClosedRoundEvent, "transactionType" | "quantity">,
): ClosedRoundEvent {
  return {
    price: null,
    amountEur: 0,
    transactionDate: "2024-01-01",
    ...partial,
  };
}

describe("computeClosedRoundsFromEvents", () => {
  it("emits a closed round when a position is fully sold", () => {
    const rounds = computeClosedRoundsFromEvents([
      event({
        transactionType: "buy",
        quantity: 10,
        price: 100,
        amountEur: 1000,
        fee: 5,
        transactionDate: "2024-01-10",
      }),
      event({
        transactionType: "sell",
        quantity: 10,
        price: 120,
        amountEur: -1200,
        fee: 2,
        tax: 10,
        transactionDate: "2024-06-15",
      }),
    ]);

    expect(rounds).toHaveLength(1);
    expect(rounds[0]?.sharesTotal).toBe(10);
    expect(rounds[0]?.costBasisEur).toBeCloseTo(1005);
    expect(rounds[0]?.grossProceedsEur).toBe(1200);
    expect(rounds[0]?.grossPnlEur).toBeCloseTo(195);
    expect(rounds[0]?.feesTotal).toBeCloseTo(7);
    expect(rounds[0]?.tradeTaxTotal).toBe(10);
    expect(rounds[0]?.netPnlEur).toBeCloseTo(195 - 2 - 10);
    expect(rounds[0]?.closeDate).toBe("2024-06-15");
    expect(rounds[0]?.openDate).toBe("2024-01-10");
    expect(rounds[0]?.holdingDays).toBe(157);
  });

  it("keeps the first closed round after the same symbol is opened again", () => {
    const rounds = computeClosedRoundsFromEvents([
      event({
        transactionType: "buy",
        quantity: 10,
        price: 100,
        amountEur: 1000,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "sell",
        quantity: 10,
        price: 110,
        amountEur: -1100,
        transactionDate: "2024-06-01",
      }),
      event({
        transactionType: "buy",
        quantity: 4,
        price: 120,
        amountEur: 480,
        transactionDate: "2024-09-01",
      }),
    ]);

    expect(rounds).toHaveLength(1);
    expect(rounds[0]?.roundIndex).toBe(0);
    expect(rounds[0]?.sharesTotal).toBe(10);
    expect(rounds[0]?.closeDate).toBe("2024-06-01");
    expect(rounds[0]?.openDate).toBe("2024-01-01");
    expect(rounds[0]?.grossPnlEur).toBeCloseTo(100);
  });

  it("supports multiple closed rounds for the same symbol", () => {
    const rounds = computeClosedRoundsFromEvents([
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
        quantity: 3,
        price: 25,
        amountEur: -75,
        transactionDate: "2024-04-01",
      }),
    ]);

    expect(rounds).toHaveLength(2);
    expect(rounds[0]?.roundIndex).toBe(0);
    expect(rounds[1]?.roundIndex).toBe(1);
    expect(rounds[0]?.grossPnlEur).toBeCloseTo(10);
    expect(rounds[1]?.grossPnlEur).toBeCloseTo(15);
  });

  it("does not emit a round for partial sells", () => {
    const rounds = computeClosedRoundsFromEvents([
      event({
        transactionType: "buy",
        quantity: 10,
        price: 50,
        amountEur: 500,
      }),
      event({
        transactionType: "sell",
        quantity: 4,
        price: 60,
        amountEur: -240,
        transactionDate: "2024-02-01",
      }),
    ]);

    expect(rounds).toHaveLength(0);
  });

  it("attributes dividends received during an open round", () => {
    const rounds = computeClosedRoundsFromEvents([
      event({
        transactionType: "buy",
        quantity: 2,
        price: 40,
        amountEur: 80,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "dividend",
        quantity: 0,
        amountEur: 10,
        tax: 2.5,
        transactionDate: "2024-02-01",
      }),
      event({
        transactionType: "sell",
        quantity: 2,
        price: 45,
        amountEur: -90,
        transactionDate: "2024-03-01",
      }),
    ]);

    expect(rounds).toHaveLength(1);
    expect(rounds[0]?.dividendsGrossEur).toBe(10);
    expect(rounds[0]?.dividendTaxTotal).toBe(2.5);
    expect(rounds[0]?.dividendsNetEur).toBe(7.5);
    const round = rounds[0];
    expect(round?.netPnlEur).toBeCloseTo(
      (round?.grossPnlEur ?? 0) + (round?.dividendsNetEur ?? 0),
    );
    expect(rounds[0]?.dividendYieldPct).toBeCloseTo((7.5 / 80) * 100);
  });

  it("ignores dividends outside an active holding window", () => {
    const rounds = computeClosedRoundsFromEvents([
      event({
        transactionType: "dividend",
        quantity: 0,
        amountEur: 5,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "buy",
        quantity: 1,
        price: 10,
        amountEur: 10,
        transactionDate: "2024-02-01",
      }),
      event({
        transactionType: "sell",
        quantity: 1,
        price: 11,
        amountEur: -11,
        transactionDate: "2024-03-01",
      }),
    ]);

    expect(rounds[0]?.dividendsNetEur).toBe(0);
  });

  it("ignores sells when no open round is active", () => {
    const rounds = computeClosedRoundsFromEvents([
      event({
        transactionType: "sell",
        quantity: 5,
        price: 100,
        amountEur: -500,
        transactionDate: "2024-01-01",
      }),
    ]);

    expect(rounds).toHaveLength(0);
  });

  it("computes per-share metrics", () => {
    const rounds = computeClosedRoundsFromEvents([
      event({
        transactionType: "opening_balance",
        quantity: 4,
        price: 25,
        amountEur: 100,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "sell",
        quantity: 4,
        price: 30,
        amountEur: -120,
        transactionDate: "2024-02-01",
      }),
    ]);

    expect(rounds[0]?.avgCostPerShare).toBe(25);
    expect(rounds[0]?.avgSellPricePerShare).toBe(30);
    expect(rounds[0]?.pnlPerShare).toBe(5);
    expect(rounds[0]?.grossPnlPct).toBeCloseTo(20);
  });

  it("clamps oversell quantity to the open position size", () => {
    const rounds = computeClosedRoundsFromEvents([
      event({
        transactionType: "buy",
        quantity: 5,
        price: 10,
        amountEur: 50,
        transactionDate: "2024-01-01",
      }),
      event({
        transactionType: "sell",
        quantity: 8,
        price: 12,
        amountEur: -96,
        transactionDate: "2024-02-01",
      }),
    ]);

    expect(rounds).toHaveLength(1);
    expect(rounds[0]?.sharesTotal).toBe(5);
    expect(rounds[0]?.grossProceedsEur).toBeCloseTo(60);
    expect(rounds[0]?.grossPnlEur).toBeCloseTo(10);
  });

  it("uses amountEur for cost basis, not native trade price (FX-safe)", () => {
    // USD name: price is native, amountEur is portfolio-base settlement.
    const rounds = computeClosedRoundsFromEvents([
      event({
        transactionType: "buy",
        quantity: 10,
        price: 200, // USD — must not become EUR cost
        amountEur: 1_805, // EUR settle (fees included)
        fee: 5.5,
        feeBase: 5,
        transactionDate: "2025-01-10",
      }),
      event({
        transactionType: "sell",
        quantity: 10,
        price: 220, // USD
        amountEur: -1_980, // €198 / sh
        fee: 2.2,
        feeBase: 2,
        transactionDate: "2026-03-01",
      }),
    ]);

    expect(rounds).toHaveLength(1);
    // Cross-currency: cost = amountEur only (no native price, no fee re-add).
    expect(rounds[0]?.costBasisEur).toBeCloseTo(1_805);
    expect(rounds[0]?.grossProceedsEur).toBeCloseTo(1_980);
    expect(rounds[0]?.grossPnlEur).toBeCloseTo(175);
    expect(rounds[0]?.netPnlEur).toBeCloseTo(175 - 2);
    expect(rounds[0]?.avgCostPerShare).toBeCloseTo(180.5);
  });

  it("allocates average cost across partial sells before full close", () => {
    const rounds = computeClosedRoundsFromEvents([
      event({
        transactionType: "buy",
        quantity: 10,
        price: 100,
        amountEur: 1_000,
        transactionDate: "2025-01-01",
      }),
      event({
        transactionType: "sell",
        quantity: 4,
        price: 120,
        amountEur: -480,
        transactionDate: "2025-06-01",
      }),
      event({
        transactionType: "buy",
        quantity: 6,
        price: 80,
        amountEur: 480,
        transactionDate: "2025-07-01",
      }),
      event({
        transactionType: "sell",
        quantity: 12,
        price: 100,
        amountEur: -1_200,
        transactionDate: "2026-01-15",
      }),
    ]);

    expect(rounds).toHaveLength(1);
    // Remaining after first sell: 6 @ €100; +6 @ €80 → 12 @ €90; sold 4+12=16
    // Cost: 4*100 + 12*90 = 400 + 1080 = 1480
    expect(rounds[0]?.sharesTotal).toBe(16);
    expect(rounds[0]?.costBasisEur).toBeCloseTo(1_480);
    expect(rounds[0]?.grossProceedsEur).toBeCloseTo(1_680);
    expect(rounds[0]?.grossPnlEur).toBeCloseTo(200);
  });

  it("does not close a round on a watch-only transfer_out", () => {
    const txid = "cd".repeat(32);
    const rounds = computeClosedRoundsFromEvents([
      event({
        transactionType: "buy",
        quantity: 1,
        amountEur: 95000,
        transactionDate: "2025-01-01",
      }),
      event({
        transactionType: "transfer_out",
        quantity: 1,
        amountEur: -56000,
        transactionDate: "2026-08-09",
        externalRef: `btc:${txid}:out`,
      }),
    ]);
    expect(rounds).toHaveLength(0);
  });
});
