import { describe, expect, it } from "vitest";

import {
  cashAccountBalance,
  cashWalletLogbookEventValue,
  isManualCashBalanceAccount,
  isManualCashBalanceSymbol,
  signedCashDelta,
} from "@/lib/captain/accounts/cash-balance-shared";
import { allocateAssetClasses } from "@/lib/captain/bridge/treasury-shared";
import { computeCashPositionFromEvents } from "@/lib/captain/fleet/holdings-from-logbook-shared";

const ev = (
  transactionType: string,
  value: number,
  transactionDate: string,
) => ({
  transactionType,
  value,
  transactionDate,
});

describe("signedCashDelta: stored sign never matters", () => {
  it.each([
    ["transfer_in", 120, 120],
    ["transfer_in", -120, 120],
    ["transfer_out", 120, -120],
    ["transfer_out", -120, -120],
    ["fee", 2, -2],
    ["fee", -2, -2],
    ["stock_split", 5, 0],
  ])("%s %d => %d", (type, value, expected) => {
    expect(signedCashDelta(type, value)).toBe(expected);
  });
});

describe("cashAccountBalance", () => {
  it("50 then out 120 => -70 (no clamp), either stored sign", () => {
    for (const out of [120, -120]) {
      expect(
        cashAccountBalance([
          ev("opening_balance", 50, "2026-10-01"),
          ev("transfer_out", out, "2026-10-02"),
        ]),
      ).toBe(-70);
    }
  });

  it("opening keeps its sign and adds to the running total (S2-2)", () => {
    expect(cashAccountBalance([ev("opening_balance", -50, "2026-10-01")])).toBe(
      -50,
    );
    expect(
      cashAccountBalance([
        ev("transfer_in", 10, "2026-09-01"),
        ev("opening_balance", 50, "2026-10-01"),
        ev("fee", 1.5, "2026-10-03"),
      ]),
    ).toBe(58.5);
    // A second / late opening never wipes earlier flows.
    expect(
      cashAccountBalance([
        ev("opening_balance", 50, "2026-10-01"),
        ev("transfer_out", 20, "2026-10-02"),
        ev("opening_balance", 10, "2026-10-03"),
      ]),
    ).toBe(40);
  });

  it("is chronological regardless of input order", () => {
    expect(
      cashAccountBalance([
        ev("transfer_out", 120, "2026-10-02"),
        ev("opening_balance", 50, "2026-10-01"),
      ]),
    ).toBe(-70);
  });
});

describe("cash holding replay matches the card", () => {
  it("replay of opening 50 + transfer_out 120 is -70, not floored at 0", () => {
    const position = computeCashPositionFromEvents([
      {
        transactionType: "opening_balance",
        quantity: 50,
        price: 1,
        amountEur: 50,
        transactionDate: "2026-10-01",
      },
      {
        transactionType: "transfer_out",
        quantity: 120,
        price: 1,
        amountEur: -120,
        transactionDate: "2026-10-02",
      },
    ]);
    expect(position.quantity).toBe(-70);
  });

  it("allocation keeps negative cash (no NaN, cash not dropped)", () => {
    const allocation = allocateAssetClasses([
      { symbol: "AAPL", assetClass: "us_equity", marketValue: 87.06 },
      { symbol: "EUR", assetClass: "cash", marketValue: -70 },
    ]);
    expect(allocation.total).toBeCloseTo(17.06, 2);
    expect(allocation.cashValue).toBe(-70);
    expect(allocation.securitiesValue).toBeCloseTo(87.06, 2);
    for (const pct of [
      allocation.cashPct,
      allocation.securitiesPct,
      allocation.bitcoinPct,
    ]) {
      expect(Number.isNaN(pct)).toBe(false);
    }
  });
});

describe("isManualCashBalanceAccount (app + backfill scope)", () => {
  const manual = {
    accountType: "bank_cash",
    connectionStatus: "manual",
    hasBankLink: false,
    nativeCurrency: "EUR",
    isActive: true,
  };
  it("active manual EUR bank_cash is in scope", () => {
    expect(isManualCashBalanceAccount(manual)).toBe(true);
    expect(
      isManualCashBalanceAccount({ ...manual, nativeCurrency: null }),
    ).toBe(true);
  });
  it.each([
    ["inactive", { isActive: false }],
    ["connected", { connectionStatus: "connected" }],
    ["error", { connectionStatus: "error" }],
    ["bank link", { hasBankLink: true }],
    ["USD", { nativeCurrency: "USD" }],
    ["not cash", { accountType: "depot" }],
  ])("%s is out of scope", (_label, extra) => {
    expect(isManualCashBalanceAccount({ ...manual, ...extra })).toBe(false);
  });
  it("symbols: EUR/CASH only", () => {
    expect(isManualCashBalanceSymbol("eur")).toBe(true);
    expect(isManualCashBalanceSymbol("CASH")).toBe(true);
    expect(isManualCashBalanceSymbol("USD")).toBe(false);
  });
});

describe("cashWalletLogbookEventValue (stored amount_eur is unsigned)", () => {
  it("a negative card / overdraft opening keeps its minus from quantity", () => {
    expect(
      cashWalletLogbookEventValue({
        transactionType: "opening_balance",
        amountEur: 123.45,
        quantity: -123.45,
      }),
    ).toBe(-123.45);
  });

  it("the Konten balance of a stored -123.45 card snapshot is -123.45", () => {
    const row = {
      transactionType: "opening_balance",
      amountEur: 123.45,
      quantity: -123.45,
    };
    expect(
      cashAccountBalance([
        {
          transactionType: row.transactionType,
          value: cashWalletLogbookEventValue(row),
          transactionDate: "2026-12-01",
        },
      ]),
    ).toBe(-123.45);
  });

  it("pin: a positive opening and non-opening rows keep amount_eur", () => {
    expect(
      cashWalletLogbookEventValue({
        transactionType: "opening_balance",
        amountEur: 16.85,
        quantity: 16.85,
      }),
    ).toBe(16.85);
    expect(
      cashWalletLogbookEventValue({
        transactionType: "transfer_out",
        amountEur: 50,
        quantity: -50,
      }),
    ).toBe(50);
    expect(
      cashWalletLogbookEventValue({
        transactionType: "opening_balance",
        amountEur: 0,
        quantity: 0,
      }),
    ).toBe(0);
  });
});
