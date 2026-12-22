import { describe, expect, it } from "vitest";

import { logbookRowToCreateBody } from "@/lib/captain/logbook/logbook-undo-shared";
import type { LogbookRow } from "@/lib/captain/reports/logbook-shared";

const baseRow = {
  id: "tx-1",
  transactionDate: "2026-07-06",
  transactionType: "opening_balance",
  name: null,
  price: null,
  fee: 0,
  tax: 0,
  accountId: "acct-1",
  accountName: "Cash",
  accountColor: null,
  exchange: null,
  notes: null,
} as const;

describe("logbookRowToCreateBody", () => {
  it("sends portfolio base for multi-fiat cash (not native amount)", () => {
    const row = {
      ...baseRow,
      symbol: "USD",
      quantity: 150,
      amount: 150,
      amountEur: 130.02,
      currency: "USD",
      fxRate: 130.02 / 150,
    } as LogbookRow;

    const body = logbookRowToCreateBody(row);
    expect(body.amountEur).toBe(130.02);
    expect(body.quantity).toBe(150);
    expect(body.currency).toBe("USD");
  });

  it("sends portfolio base for BTC wallet", () => {
    const row = {
      ...baseRow,
      symbol: "BTC",
      quantity: 0.25,
      amount: 1000,
      amountEur: 1000,
      currency: "EUR",
      fxRate: 1,
    } as LogbookRow;

    expect(logbookRowToCreateBody(row).amountEur).toBe(1000);
  });

  it("sends native amount for equity trades", () => {
    const row = {
      ...baseRow,
      symbol: "AAPL",
      transactionType: "buy",
      quantity: 10,
      amount: 1500,
      amountEur: -1380,
      currency: "USD",
      fxRate: 0.92,
      price: 150,
    } as LogbookRow;

    const body = logbookRowToCreateBody(row);
    expect(body.amountEur).toBe(1500);
    expect(body.fxRate).toBe(0.92);
  });
});
