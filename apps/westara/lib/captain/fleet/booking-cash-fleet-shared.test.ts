import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  BOOKING_CASH_FLEET_ID_PREFIX,
  type BookingCashAccount,
  bookingCashActualsBook,
  bookingCashFleetRows,
} from "@/lib/captain/fleet/booking-cash-fleet-shared";
import { partitionFleetRows } from "@/lib/captain/fleet/fleet-shared";
import { aggregatePortfolio } from "@/lib/captain/portfolio/calculations-shared";

function account(
  overrides: Partial<BookingCashAccount> = {},
): BookingCashAccount {
  return {
    id: "petty",
    name: "Petty Cash",
    ownerLabel: "Nina Beispiel",
    accountType: "bank_cash",
    nativeCurrency: "EUR",
    connectionStatus: "manual",
    hasBankLink: false,
    actualsNet: 670,
    actualsCount: 2,
    lastActualsDate: "2026-08-26",
    ...overrides,
  };
}

describe("bookingCashFleetRows", () => {
  it("lists a manual cash box from its Istwerte net", () => {
    const rows = bookingCashFleetRows([account()], new Set());
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row?.id).toBe(`${BOOKING_CASH_FLEET_ID_PREFIX}petty`);
    expect(row?.accountName).toBe("Petty Cash");
    expect(row?.assetClass).toBe("cash");
    expect(row?.symbol).toBe("EUR");
    expect(row?.quantity).toBe(670);
    expect(row?.marketValue).toBe(670);
    expect(row?.lastPurchaseDate).toBe("2026-08-26");
    expect(row?.priceFeedStatus).toBe("na");
    expect(partitionFleetRows(rows).cash).toHaveLength(1);
  });

  it("keeps a negative manual balance", () => {
    const rows = bookingCashFleetRows(
      [account({ actualsNet: -40, actualsCount: 1 })],
      new Set(),
    );
    expect(rows[0]?.quantity).toBe(-40);
  });

  it("does not add a second row when the account already has a cash holding", () => {
    expect(bookingCashFleetRows([account()], new Set(["petty"]))).toEqual([]);
  });

  it("does not invent a balance for connected or linked cash", () => {
    expect(
      bookingCashFleetRows(
        [account({ connectionStatus: "connected", hasBankLink: true })],
        new Set(),
      ),
    ).toEqual([]);
    expect(
      bookingCashFleetRows(
        [account({ connectionStatus: "manual", hasBankLink: true })],
        new Set(),
      ),
    ).toEqual([]);
  });

  it("counts a split once: identity, not identity plus legs", () => {
    const book = bookingCashActualsBook([
      {
        flow: "expense",
        amount: 100,
        splitRole: "identity",
        date: "2026-08-01",
      },
      { flow: "expense", amount: 60, splitRole: "leg", date: "2026-08-01" },
      { flow: "expense", amount: 40, splitRole: "leg", date: "2026-08-01" },
    ]);
    expect(book).toEqual({ net: -100, count: 1, lastDate: "2026-08-01" });
    const rows = bookingCashFleetRows(
      [account({ actualsNet: book.net, actualsCount: book.count })],
      new Set(),
    );
    expect(rows[0]?.quantity).toBe(-100);
    const query = readFileSync(
      path.join(process.cwd(), "lib/captain/fleet/booking-cash-fleet.ts"),
      "utf8",
    );
    expect(query).toContain("BOOKING_CASH_EXCLUDED_SPLIT_ROLE");
    expect(query).toContain("is distinct from");
  });

  it("converts non-EUR manual cash cost so open P&L stays flat", () => {
    const rows = bookingCashFleetRows(
      [account({ nativeCurrency: "USD", actualsNet: 100, actualsCount: 1 })],
      new Set(),
    );
    const row = rows[0];
    expect(row?.costBasisBase).toBeNull();
    const summary = aggregatePortfolio(
      [
        {
          id: row?.id ?? "booking-cash:petty",
          symbol: "USD",
          accountId: "petty",
          assetClass: "cash",
          currency: "USD",
          quantity: row?.quantity ?? 0,
          avgCost: row?.avgCost ?? null,
          costBasis: row?.costBasis ?? null,
          costBasisBase: row?.costBasisBase ?? null,
          lastPrice: row?.lastPrice ?? null,
          lastPriceNative: row?.lastPriceNative ?? row?.lastPrice ?? null,
          marketValue: row?.marketValue ?? null,
          unrealizedPnl: row?.unrealizedPnl ?? null,
          unrealizedPct: row?.unrealizedPct ?? null,
          weightPct: null,
        },
      ],
      new Map([["USD", 0.9]]),
    );
    expect(summary.enrichedHoldings[0]?.marketValueBase).toBeCloseTo(90);
    expect(summary.enrichedHoldings[0]?.costBasisBase).toBeCloseTo(90);
    expect(summary.totalUnrealizedPnlBase).toBeCloseTo(0);
  });

  it("skips an empty manual box and a non-cash account", () => {
    expect(
      bookingCashFleetRows(
        [
          account({ id: "empty", actualsNet: 0, actualsCount: 0 }),
          account({ id: "loan", accountType: "other", actualsNet: -500 }),
        ],
        new Set(),
      ),
    ).toEqual([]);
  });
});
