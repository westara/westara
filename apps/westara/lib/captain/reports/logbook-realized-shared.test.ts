import { describe, expect, it } from "vitest";

import {
  buildLogbookPositionEventsQueryKey,
  computeLogbookRealizedPreview,
  logbookRealizedFromSlice,
  logbookRealizedPrimaryEur,
  logbookRealizedPrimaryPct,
  logbookRowShowsRealizedPnl,
  parseLogbookPositionEventsQueryKey,
} from "@/lib/captain/reports/logbook-realized-shared";
import type { RealizedSellSlice } from "@/lib/captain/reports/realized-from-logbook-shared";

const sampleSlice: RealizedSellSlice = {
  eventId: "sell-1",
  sellDate: "2024-06-01",
  openDate: "2024-01-01",
  quantity: 4,
  requestedQuantity: 4,
  clipped: false,
  costBasisSold: 400,
  grossRealizedPnl: 80,
  netRealizedPnl: 75,
  grossRealizedPct: 20,
  netRealizedPct: 18.75,
  holdingDays: 152,
  roundIndex: 0,
};

describe("logbook-realized-shared", () => {
  it("maps a realized slice into the logbook row shape", () => {
    expect(logbookRealizedFromSlice(sampleSlice)).toEqual({
      netEur: 75,
      grossEur: 80,
      netPct: 18.75,
      grossPct: 20,
      costBasisEur: 400,
      holdingDays: 152,
    });
  });

  it("prefers net for primary display values", () => {
    const realized = logbookRealizedFromSlice(sampleSlice);
    expect(logbookRealizedPrimaryEur(realized)).toBe(75);
    expect(logbookRealizedPrimaryPct(realized)).toBe(18.75);
  });

  it("flags sell and transfer_out for realized UI", () => {
    expect(logbookRowShowsRealizedPnl("sell")).toBe(true);
    expect(logbookRowShowsRealizedPnl("transfer_out")).toBe(true);
    expect(logbookRowShowsRealizedPnl("buy")).toBe(false);
    expect(
      logbookRowShowsRealizedPnl("transfer_out", `btc:${"ab".repeat(32)}:out`),
    ).toBe(false);
  });

  it("builds and parses position-event query keys", () => {
    const key = buildLogbookPositionEventsQueryKey({
      enabled: true,
      accountId: "acct-1",
      symbol: "aapl",
    });
    expect(key).toBe("acct-1:AAPL");
    if (key == null) {
      throw new Error("expected position-events query key");
    }
    expect(parseLogbookPositionEventsQueryKey(key)).toEqual({
      accountId: "acct-1",
      symbol: "AAPL",
    });
    expect(
      buildLogbookPositionEventsQueryKey({
        enabled: false,
        accountId: "acct-1",
        symbol: "AAPL",
      }),
    ).toBeNull();
  });

  it("computes a pure realized preview from history + draft", () => {
    const preview = computeLogbookRealizedPreview(
      [
        {
          id: "buy-1",
          transactionType: "buy",
          quantity: 10,
          price: 100,
          amountEur: 1000,
          transactionDate: "2024-01-01",
        },
      ],
      {
        transactionType: "sell",
        quantity: 4,
        amountEur: 480,
        fee: 0,
        tax: 0,
        transactionDate: "2024-06-01",
      },
    );
    expect(preview.status).toBe("ok");
    expect(preview.realized?.grossEur).toBeCloseTo(80);
    expect(preview.realized?.netPct).toBeCloseTo(20);
  });

  it("uses costBasisMethod for preview (FIFO vs average diverge on partial exit)", () => {
    const history = [
      {
        id: "b1",
        transactionType: "buy" as const,
        quantity: 10,
        price: 100,
        amountEur: 1000,
        transactionDate: "2024-01-01",
      },
      {
        id: "b2",
        transactionType: "buy" as const,
        quantity: 10,
        price: 200,
        amountEur: 2000,
        transactionDate: "2024-02-01",
      },
    ];
    const draft = {
      transactionType: "sell",
      quantity: 10,
      amountEur: 1500,
      fee: 0,
      tax: 0,
      transactionDate: "2024-03-01",
    };
    const fifo = computeLogbookRealizedPreview(history, {
      ...draft,
      costBasisMethod: "fifo",
    });
    const average = computeLogbookRealizedPreview(history, {
      ...draft,
      costBasisMethod: "average",
    });
    expect(fifo.realized?.grossEur).toBeCloseTo(500);
    expect(average.realized?.grossEur).toBeCloseTo(0);
  });

  it("marks clipped previews when exit exceeds open lots", () => {
    const preview = computeLogbookRealizedPreview(
      [
        {
          id: "buy-1",
          transactionType: "buy",
          quantity: 2,
          price: 50,
          amountEur: 100,
          transactionDate: "2024-01-01",
        },
      ],
      {
        transactionType: "sell",
        quantity: 10,
        amountEur: 600,
        fee: 0,
        tax: 0,
        transactionDate: "2024-06-01",
      },
    );
    expect(preview.status).toBe("clipped");
    expect(preview.clipped).toBe(true);
    expect(preview.realized).not.toBeNull();
  });

  it("defers realized preview when trade currency differs from portfolio base", () => {
    const preview = computeLogbookRealizedPreview(
      [
        {
          id: "buy-1",
          transactionType: "buy",
          quantity: 10,
          price: 100,
          amountEur: 1000,
          transactionDate: "2024-01-01",
        },
      ],
      {
        transactionType: "sell",
        quantity: 4,
        amountEur: 480,
        fee: 0,
        tax: 0,
        transactionDate: "2024-06-01",
        tradeCurrency: "USD",
        portfolioBase: "EUR",
      },
    );
    expect(preview.status).toBe("currency_deferred");
    expect(preview.realized).toBeNull();
  });

  it("marks no lots as-of date when sell precedes buys", () => {
    const preview = computeLogbookRealizedPreview(
      [
        {
          id: "buy-1",
          transactionType: "buy",
          quantity: 10,
          price: 100,
          amountEur: 1000,
          transactionDate: "2024-06-01",
        },
      ],
      {
        transactionType: "sell",
        quantity: 2,
        amountEur: 240,
        fee: 0,
        tax: 0,
        transactionDate: "2024-01-01",
        tradeCurrency: "EUR",
        portfolioBase: "EUR",
      },
    );
    expect(preview.status).toBe("no_lots_as_of_date");
    expect(preview.realized).toBeNull();
  });
});
