import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  cashSpendAmountAllowed,
  cashSpendChipFillsAmount,
  isDepositedSpendSlip,
  planPortemonnaieSpend,
} from "@/lib/captain/budget/budget-cash-spend-shared";

describe("planPortemonnaieSpend", () => {
  it("books the whole stand on the wallet when nothing is sitting on a slip", () => {
    expect(
      planPortemonnaieSpend({ stand: 3.32, amount: 3.32, slips: [] }),
    ).toEqual({
      ok: true,
      allocations: [],
      walletExpense: 3.32,
    });
  });

  it("refuses an empty amount and anything above the stand", () => {
    expect(planPortemonnaieSpend({ stand: 50, amount: 0, slips: [] })).toEqual({
      ok: false,
      reason: "empty",
    });
    expect(
      planPortemonnaieSpend({ stand: 50, amount: 50.01, slips: [] }),
    ).toEqual({ ok: false, reason: "over_balance" });
    expect(planPortemonnaieSpend({ stand: -5, amount: 1, slips: [] })).toEqual({
      ok: false,
      reason: "over_balance",
    });
  });

  it("takes the oldest deposited slip first, then the next, and books the uncovered rest", () => {
    const plan = planPortemonnaieSpend({
      stand: 100,
      amount: 60,
      slips: [
        { id: "new", date: "2026-02-02", amount: 40 },
        { id: "old", date: "2026-01-01", amount: 10 },
        { id: "rest", date: "2026-01-01", amount: 4, autoRest: true },
      ],
    });
    expect(plan).toEqual({
      ok: true,
      allocations: [
        { slipId: "old", amount: 10 },
        { slipId: "new", amount: 40 },
      ],
      walletExpense: 10,
    });
  });

  it("does not allocate more than the stand even when slips sum higher", () => {
    const plan = planPortemonnaieSpend({
      stand: 10,
      amount: 10,
      slips: [
        { id: "b", date: "2026-02-01", amount: 40 },
        { id: "a", date: "2026-01-01", amount: 30 },
      ],
    });
    expect(plan).toEqual({
      ok: true,
      allocations: [{ slipId: "a", amount: 10 }],
      walletExpense: 0,
    });
  });

  it("splits one Ausgabe across two slips, oldest first, without a wallet rest", () => {
    expect(
      planPortemonnaieSpend({
        stand: 50,
        amount: 50,
        slips: [
          { id: "b", date: "2026-03-02", amount: 30 },
          { id: "a", date: "2026-03-01", amount: 40 },
        ],
      }),
    ).toEqual({
      ok: true,
      allocations: [
        { slipId: "a", amount: 40 },
        { slipId: "b", amount: 10 },
      ],
      walletExpense: 0,
    });
  });
});

describe("Ausgabe field rules", () => {
  it("fills from a chip only while the amount is empty or zero", () => {
    expect(cashSpendChipFillsAmount("")).toBe(true);
    expect(cashSpendChipFillsAmount("0")).toBe(true);
    expect(cashSpendChipFillsAmount("0,00")).toBe(true);
    expect(cashSpendChipFillsAmount("3,32")).toBe(false);
  });

  it("accepts an amount inside the stand", () => {
    expect(cashSpendAmountAllowed(3.32, 3.32)).toBe(true);
    expect(cashSpendAmountAllowed(3.33, 3.32)).toBe(false);
    expect(cashSpendAmountAllowed(0, 3.32)).toBe(false);
  });

  it("skips autoRest and slips that are not in the tin yet", () => {
    expect(
      isDepositedSpendSlip({
        identityId: "atm-1",
        depositedIdentityIds: ["atm-1"],
      }),
    ).toBe(true);
    expect(
      isDepositedSpendSlip({
        autoRest: true,
        identityId: "atm-1",
        depositedIdentityIds: ["atm-1"],
      }),
    ).toBe(false);
    expect(
      isDepositedSpendSlip({
        identityId: "giro-only",
        depositedIdentityIds: ["atm-1"],
      }),
    ).toBe(false);
  });
});

describe("Ausgabe write flags", () => {
  it("keeps the unspent remainder in the tin and can close one slip", () => {
    const src = readFileSync(
      `${process.cwd()}/lib/captain/budget/budget-cash-spend.ts`,
      "utf8",
    );
    expect(src).toContain("skipCashAutoCategory: true");
    expect(src).toContain("allowSingleSpendLeg: true");
  });
});
