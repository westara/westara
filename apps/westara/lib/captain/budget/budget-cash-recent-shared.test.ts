import { describe, expect, it } from "vitest";

import { recentCashSpends } from "@/lib/captain/budget/budget-cash-recent-shared";
import { BUDGET_CASH_SPENT_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";

type Row = Parameters<typeof recentCashSpends>[0]["bookings"][number];

const row = (over: Partial<Row>): Row => ({
  id: "r",
  accountId: "wallet",
  date: "2026-12-20",
  amount: 12.5,
  flow: "expense",
  category: "Groceries",
  splitRole: null,
  splitParentId: null,
  notes: null,
  ...over,
});

const run = (bookings: Row[]) =>
  recentCashSpends({
    bookings,
    walletIds: new Set(["wallet"]),
    withdrawalIds: new Set(["atm"]),
    since: "2026-11-01",
  });

describe("recentCashSpends", () => {
  it("counts wallet bookings and the parts of a withdrawal", () => {
    expect(
      run([
        row({ id: "a", notes: " Bakery " }),
        row({
          id: "b",
          accountId: "giro",
          splitRole: "leg",
          splitParentId: "atm",
          amount: -8,
        }),
      ]),
    ).toEqual([
      {
        id: "a",
        date: "2026-12-20",
        amount: 12.5,
        category: "Groceries",
        note: "Bakery",
      },
      {
        id: "b",
        date: "2026-12-20",
        amount: 8,
        category: "Groceries",
        note: null,
      },
    ]);
  });

  it("leaves out card payments, transfers, the slip itself, income and old rows", () => {
    expect(
      run([
        row({ accountId: "giro" }),
        row({ accountId: "giro", splitRole: "leg", splitParentId: "rewe" }),
        row({ category: "Account transfer", splitRole: "leg" }),
        row({ splitRole: "identity" }),
        row({ flow: "income" }),
        row({ amount: 0 }),
        row({ date: "2026-10-31" }),
      ]).map((r) => r.category),
    ).toEqual([]);
  });

  it("leaves out a rest the app booked by itself, keeps the person's part", () => {
    const leg = {
      accountId: "giro",
      splitRole: "leg",
      splitParentId: "atm",
    };
    const rows = [
      row({ ...leg, id: "rest", category: BUDGET_CASH_SPENT_CATEGORY }),
      row({ ...leg, id: "mine" }),
    ];
    expect(run(rows).map((r) => r.id)).toEqual(["mine"]);
  });

  it("stops at three", () => {
    expect(run(["a", "b", "c", "d"].map((id) => row({ id }))).length).toBe(3);
  });
});
