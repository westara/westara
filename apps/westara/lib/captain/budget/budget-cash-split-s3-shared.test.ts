import { describe, expect, it, vi } from "vitest";

import {
  CASH_UNDO_TOAST_MS,
  cashChipGroups,
  cashDoneSplits,
  cashSplitCategoryOptions,
  cashSplitDefaultCategory,
  cashSplitLinesState,
  createPausableCountdown,
  recentCashChipCategories,
} from "@/lib/captain/budget/budget-cash-split-s3-shared";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  BUDGET_CASH_SPENT_CATEGORY,
} from "@/lib/captain/budget/budget-categories-shared";

const ME = "me";
const PARTNER = "partner";

describe("S3-b D7 chips: viewer's recent expense categories first", () => {
  const rows = [
    { userId: ME, date: "2026-10-01", flow: "expense", category: "Groceries" },
    {
      userId: ME,
      date: "2026-10-09",
      flow: "expense",
      category: "Restaurants",
    },
    {
      userId: PARTNER,
      date: "2026-10-12",
      flow: "expense",
      category: "Travel",
    },
    { userId: ME, date: "2026-10-08", flow: "expense", category: "Groceries" },
    {
      userId: ME,
      date: "2026-10-10",
      flow: "expense",
      category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
    },
    { userId: ME, date: "2026-10-07", flow: "income", category: "Salary" },
    { userId: ME, date: "2026-10-06", flow: "expense", category: "Leisure" },
    { userId: ME, date: "2026-10-05", flow: "expense", category: "Health" },
    { userId: ME, date: "2026-10-04", flow: "expense", category: "Shopping" },
    { userId: ME, date: "2026-10-03", flow: "expense", category: "Transport" },
  ];

  it("orders by most recent use, viewer only, max 5", () => {
    expect(recentCashChipCategories(rows, ME)).toEqual([
      "Restaurants",
      "Groceries",
      "Leisure",
      "Health",
      "Shopping",
    ]);
  });

  it("never uses the partner's bookings", () => {
    expect(recentCashChipCategories(rows, ME)).not.toContain("Travel");
    expect(recentCashChipCategories(rows, PARTNER)).toEqual(["Travel"]);
  });

  it("the rest follows in 'Alle Kategorien' without duplicates", () => {
    const groups = cashChipGroups(["Restaurants", "Groceries"]);
    expect(groups.recent).toEqual(["Restaurants", "Groceries"]);
    expect(groups.all).not.toContain("Groceries");
    expect(groups.all.length).toBeGreaterThan(3);
  });

  it("the picker drops transfer and cash spent, and keeps a custom label", () => {
    const options = cashSplitCategoryOptions(
      [
        BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        "Kita extra",
        BUDGET_CASH_SPENT_CATEGORY,
      ],
      ["Wochenmarkt"],
    );
    const values = options.map((option) => option.value);
    expect(values).not.toContain(BUDGET_ACCOUNT_TRANSFER_CATEGORY);
    expect(values).not.toContain(BUDGET_CASH_SPENT_CATEGORY);
    expect(values).toContain("Groceries");
    expect(values.at(-2)).toBe("Kita extra");
    expect(values.at(-1)).toBe("Wochenmarkt");
    expect(
      cashSplitDefaultCategory(
        [BUDGET_ACCOUNT_TRANSFER_CATEGORY, "Kita extra"],
        options,
      ),
    ).toBe("Kita extra");
    expect(cashSplitDefaultCategory([], options)).toBe(options[0]?.value);
  });
});

describe("S3-a Verlauf undo list", () => {
  it("lists the viewer's split ATM withdrawals, newest first", () => {
    const base = {
      flow: "expense",
      payee: "Sparkasse",
      bankPayee: "Bargeldauszahlung GA 1",
    };
    const out = cashDoneSplits(
      [
        {
          ...base,
          id: "a",
          userId: ME,
          date: "2026-10-10",
          amount: 120,
          splitRole: "identity",
        },
        {
          ...base,
          id: "b",
          userId: ME,
          date: "2026-10-12",
          amount: -50,
          splitRole: "identity",
        },
        {
          ...base,
          id: "c",
          userId: ME,
          date: "2026-10-12",
          amount: 50,
          splitRole: null,
        },
        {
          ...base,
          id: "d",
          userId: PARTNER,
          date: "2026-10-12",
          amount: 50,
          splitRole: "identity",
        },
      ],
      ME,
    );
    expect(out).toEqual([
      { budgetTransactionId: "b", date: "2026-10-12", amount: 50 },
      { budgetTransactionId: "a", date: "2026-10-10", amount: 120 },
    ]);
  });
});

describe("D5 undo toast countdown", () => {
  it("is 10 s and pauses on hover and focus", () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    const timer = createPausableCountdown({ ms: CASH_UNDO_TOAST_MS, onDone });
    expect(CASH_UNDO_TOAST_MS).toBe(10_000);
    vi.advanceTimersByTime(6_000);
    timer.pause("hover");
    vi.advanceTimersByTime(30_000);
    expect(onDone).not.toHaveBeenCalled();
    timer.pause("focus");
    timer.resume("hover");
    vi.advanceTimersByTime(30_000);
    expect(onDone).not.toHaveBeenCalled();
    timer.resume("focus");
    vi.advanceTimersByTime(3_999);
    expect(onDone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onDone).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe("done-when #3 over-allocation", () => {
  it("45 + 90 on 120 is blocked with −15 left", () => {
    expect(
      cashSplitLinesState(120, [
        { category: "Groceries", amount: 45 },
        { category: "Leisure", amount: 90 },
      ]),
    ).toEqual({ total: 135, remaining: -15, tooMuch: true, canFinish: false });
  });

  it("75 on 120 leaves 45 and can finish (done-when #2 split part)", () => {
    expect(
      cashSplitLinesState(120, [
        { category: "Groceries", amount: 75 },
        { category: "Leisure", amount: null },
      ]),
    ).toEqual({ total: 75, remaining: 45, tooMuch: false, canFinish: true });
  });

  it("no line with an amount cannot finish", () => {
    expect(cashSplitLinesState(120, []).canFinish).toBe(false);
  });
});
