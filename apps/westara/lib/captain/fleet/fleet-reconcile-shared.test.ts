import { describe, expect, it } from "vitest";

import {
  buildFleetReconcile,
  fleetInstrumentLookupKey,
  fleetPositionKey,
  fleetReconcileBadgeKey,
  fleetRowSelector,
  foldLogbookNetQuantities,
  foldLogbookReplayNetQuantitiesBySymbol,
} from "@/lib/captain/fleet/fleet-reconcile-shared";

describe("buildFleetReconcile", () => {
  it("flags orphan holdings without logbook events", () => {
    const reconcile = buildFleetReconcile({
      fleetQuantity: 10,
      logbookNetQuantity: 0,
      eventCount: 0,
    });
    expect(reconcile.mismatch).toBe(true);
    expect(fleetReconcileBadgeKey(reconcile)).toBe("noEvents");
  });

  it("flags quantity drift when events exist", () => {
    const reconcile = buildFleetReconcile({
      fleetQuantity: 10,
      logbookNetQuantity: 7,
      eventCount: 3,
    });
    expect(reconcile.mismatch).toBe(true);
    expect(fleetReconcileBadgeKey(reconcile)).toBe("drift");
  });

  it("clears mismatch when quantities align", () => {
    const reconcile = buildFleetReconcile({
      fleetQuantity: 5,
      logbookNetQuantity: 5,
      eventCount: 2,
    });
    expect(reconcile.mismatch).toBe(false);
    expect(fleetReconcileBadgeKey(reconcile)).toBeNull();
  });
});

describe("fleetInstrumentLookupKey", () => {
  it("keeps two members with the same ticker on separate overlay keys", () => {
    const a = fleetInstrumentLookupKey("user-a", "AAPL");
    const b = fleetInstrumentLookupKey("user-b", "AAPL");
    expect(a).not.toBe(b);
    expect(a).toBe("user-a:AAPL");
    expect(fleetPositionKey("acct-a", "AAPL")).not.toBe(
      fleetPositionKey("acct-b", "AAPL"),
    );
  });
});

describe("fleetRowSelector", () => {
  it("quotes account-scoped row keys for attribute selectors", () => {
    expect(fleetRowSelector("acct-1", "btc")).toBe(
      '[data-fleet-row="acct-1:BTC"]',
    );
  });
});

describe("foldLogbookNetQuantities", () => {
  it("aggregates signed quantity per account and symbol", () => {
    const map = foldLogbookNetQuantities([
      {
        accountId: "a1",
        symbol: "btc",
        transactionType: "buy",
        quantity: "2",
      },
      {
        accountId: "a1",
        symbol: "BTC",
        transactionType: "sell",
        quantity: "0.5",
      },
    ]);

    expect(map.get("a1:BTC")).toEqual({
      netQuantity: 1.5,
      eventCount: 2,
    });
  });

  it("sums replay net quantities per ticker across accounts", () => {
    const map = foldLogbookReplayNetQuantitiesBySymbol([
      {
        accountId: "depot-a",
        symbol: "A2JEXP",
        transactionType: "buy",
        quantity: "5",
        transactionDate: "2024-01-01",
        amountEur: "10000",
        price: "2000",
      },
      {
        accountId: "depot-a",
        symbol: "A2JEXP",
        transactionType: "stock_split",
        quantity: "125",
        transactionDate: "2026-04-08",
        notes: "stock_split:5:125",
        amountEur: "0",
      },
      {
        accountId: "depot-b",
        symbol: "TOI",
        transactionType: "buy",
        quantity: "100",
        transactionDate: "2024-01-01",
        amountEur: "5000",
      },
    ]);

    expect(map.get("A2JEXP")).toBe(125);
    expect(map.get("TOI")).toBe(100);
  });

  it("applies stock_split replay instead of ignoring split rows", () => {
    const map = foldLogbookNetQuantities([
      {
        accountId: "depot",
        symbol: "A2JEXP",
        transactionType: "buy",
        quantity: "5",
        transactionDate: "2024-01-01",
        amountEur: "10000",
        price: "2000",
      },
      {
        accountId: "depot",
        symbol: "A2JEXP",
        transactionType: "stock_split",
        quantity: "125",
        transactionDate: "2026-04-08",
        notes: "stock_split:5:125",
        amountEur: "0",
      },
    ]);

    expect(map.get("depot:A2JEXP")).toEqual({
      netQuantity: 125,
      eventCount: 2,
    });
  });
});
