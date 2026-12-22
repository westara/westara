import { describe, expect, it } from "vitest";

import {
  computeMonthStockEconomicPnl,
  nextMonthStartIso,
} from "@/lib/captain/bridge/bridge-month-stock-pnl-shared";

const MONTH = {
  monthStart: "2026-08-01",
  nextMonthStart: "2026-09-01",
};

function buy(
  day: string,
  qty: number,
  amountEur: number,
): Parameters<typeof computeMonthStockEconomicPnl>[0]["events"][number] {
  return {
    transactionType: "buy",
    quantity: qty,
    price: amountEur / qty,
    amountEur,
    feeBase: 0,
    taxBase: 0,
    transactionDate: day,
  };
}

function sell(
  day: string,
  qty: number,
  amountEur: number,
): Parameters<typeof computeMonthStockEconomicPnl>[0]["events"][number] {
  return {
    transactionType: "sell",
    quantity: qty,
    price: amountEur / qty,
    amountEur,
    feeBase: 0,
    taxBase: 0,
    transactionDate: day,
  };
}

describe("nextMonthStartIso", () => {
  it("rolls the year in December", () => {
    expect(nextMonthStartIso(2026, 8)).toBe("2026-09-01");
    expect(nextMonthStartIso(2026, 12)).toBe("2027-01-01");
  });
});

describe("computeMonthStockEconomicPnl", () => {
  it("marks a held-through lot vs month-start, not vs Einstand", () => {
    const pnl = computeMonthStockEconomicPnl({
      ...MONTH,
      events: [buy("2025-01-10", 10, 500)],
      monthStartPrice: 100,
      lastPrice: 110,
    });
    expect(pnl.unrealizedPnl).toBeCloseTo(100, 6);
    expect(pnl.realizedPnl).toBe(0);
    expect(pnl.totalPnl).toBeCloseTo(100, 6);
  });

  it("marks an in-month buy vs purchase, not vs month-start", () => {
    const pnl = computeMonthStockEconomicPnl({
      ...MONTH,
      events: [buy("2026-08-12", 10, 1000)],
      monthStartPrice: 80,
      lastPrice: 110,
    });
    expect(pnl.unrealizedPnl).toBeCloseTo(100, 6);
    expect(pnl.realizedPnl).toBe(0);
  });

  it("realizes a held-through sell vs month-start, not vs Einstand", () => {
    const pnl = computeMonthStockEconomicPnl({
      ...MONTH,
      events: [buy("2025-01-10", 10, 500), sell("2026-08-20", 10, 1080)],
      monthStartPrice: 100,
      lastPrice: 120,
    });
    expect(pnl.realizedPnl).toBeCloseTo(80, 6);
    expect(pnl.unrealizedPnl).toBe(0);
    expect(pnl.totalPnl).toBeCloseTo(80, 6);
  });

  it("counts a same-month round trip as sell minus buy", () => {
    const pnl = computeMonthStockEconomicPnl({
      ...MONTH,
      events: [buy("2026-08-04", 10, 1000), sell("2026-08-18", 10, 1100)],
      monthStartPrice: 70,
      lastPrice: 200,
    });
    expect(pnl.realizedPnl).toBeCloseTo(100, 6);
    expect(pnl.unrealizedPnl).toBe(0);
  });

  it("splits a partial sell and remaining mark", () => {
    const pnl = computeMonthStockEconomicPnl({
      ...MONTH,
      events: [buy("2025-03-01", 10, 400), sell("2026-08-10", 4, 440)],
      monthStartPrice: 100,
      lastPrice: 112,
    });
    expect(pnl.realizedPnl).toBeCloseTo(40, 6);
    expect(pnl.unrealizedPnl).toBeCloseTo(72, 6);
    expect(pnl.totalPnl).toBeCloseTo(112, 6);
  });

  it("does not treat transfer_out as realized Kurse", () => {
    const pnl = computeMonthStockEconomicPnl({
      ...MONTH,
      events: [
        buy("2025-01-10", 10, 500),
        {
          transactionType: "transfer_out",
          quantity: 10,
          price: 110,
          amountEur: 1100,
          feeBase: 0,
          taxBase: 0,
          transactionDate: "2026-08-15",
        },
      ],
      monthStartPrice: 100,
      lastPrice: 110,
    });
    expect(pnl.realizedPnl).toBe(0);
    expect(pnl.unrealizedPnl).toBe(0);
  });

  it("is 0 for held-through lots when month-start mark is missing", () => {
    const pnl = computeMonthStockEconomicPnl({
      ...MONTH,
      events: [buy("2025-01-10", 10, 500)],
      monthStartPrice: null,
      lastPrice: 110,
    });
    expect(pnl.totalPnl).toBe(0);
  });
});
