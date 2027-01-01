import { describe, expect, it } from "vitest";

import { summarizeBankCsvRows } from "@/lib/captain/ai/bank-csv-analysis-shared";
import type { BankCsvTransactionRow } from "@/lib/captain/ai/bank-csv-types-shared";
import { buildCfoPack } from "@/lib/captain/ai/cfo-pack-shared";
import { excludesFromBudgetTotals } from "@/lib/captain/budget/budget-categories-shared";
import {
  currentAccountNameMatch,
  formSavingsAccount,
  planSavingsSuggestions,
  resolveSavingsAccount,
  SAVINGS_BUDGET_CATEGORY,
  type SavingsAccountRef,
  type SavingsBooking,
  savingsActualParts,
  savingsCategoryDisplayActual,
  savingsRateFromActual,
  savingsSuggestionApplyIds,
} from "@/lib/captain/budget/savings-shared";

const GIRO = "11111111-1111-4111-8111-111111111111";
const DAY = "22222222-2222-4222-8222-222222222222";
const GIRO_B = "33333333-3333-4333-8333-333333333333";
const DEPOT = "44444444-4444-4444-8444-444444444444";

const accounts: SavingsAccountRef[] = [
  { id: GIRO, name: "Giro", accountType: "bank_cash", savingsAccount: false },
  {
    id: DAY,
    name: "Tagesgeld",
    accountType: "bank_cash",
    savingsAccount: true,
  },
  { id: GIRO_B, name: "Giro Zwei", accountType: "bank_cash" },
  {
    id: DEPOT,
    name: "Depot",
    accountType: "bank_portfolio",
    savingsAccount: false,
  },
];

function booking(input: SavingsBooking): SavingsBooking {
  return input;
}

describe("resolveSavingsAccount", () => {
  it("lets an explicit false win on a depot", () => {
    expect(
      resolveSavingsAccount({
        name: "Depot",
        accountType: "bank_portfolio",
        savingsAccount: false,
      }),
    ).toBe(false);
    expect(
      resolveSavingsAccount({
        name: "Depot",
        accountType: "bank_portfolio",
        savingsAccount: null,
      }),
    ).toBe(true);
    expect(
      resolveSavingsAccount({
        name: "Depot",
        accountType: "bank_portfolio",
        savingsAccount: null,
        statementBook: true,
      }),
    ).toBe(false);
    expect(
      resolveSavingsAccount({
        name: "Depot",
        accountType: "bank_portfolio",
        savingsAccount: true,
        statementBook: true,
      }),
    ).toBe(true);
    expect(
      resolveSavingsAccount({
        name: "Giro",
        accountType: "bank_cash",
        savingsAccount: true,
      }),
    ).toBe(true);
  });
});

describe("formSavingsAccount", () => {
  const create = (name: string, savingsAccount: boolean | null = null) =>
    formSavingsAccount(
      { accountType: "bank_cash", name, savingsAccount },
      "create",
    );

  it("starts unticked for a current account in every app language", async () => {
    for (const l of "da de el en es fr it nl pl pt ru".split(" ")) {
      const messages = (await import(`../../../messages/${l}.json`)).default;
      const name = messages.familyWealth.activationFirstBalanceName as string;
      expect(currentAccountNameMatch({ name }), l).toBe(true);
      expect(create(name), l).toBe(false);
    }
  });

  it.each(["ING Giro", "Gehaltskonto", "Current  account", "GIROKONTO 2"])(
    "starts unticked for %s",
    (name) => expect(create(name)).toBe(false),
  );

  it.each(["", "Commerzbank", "Tagesgeld", "Giro Sparkonto", "Sparkasse"])(
    "starts ticked for %j",
    (name) => expect(create(name)).toBe(true),
  );

  it("follows the captain, not the name", () => {
    expect(create("Girokonto", true)).toBe(true);
    expect(create("Commerzbank", false)).toBe(false);
  });

  it("leaves depots and stored accounts on the guess", () => {
    const depot = { accountType: "bank_portfolio", name: "Giro Depot" };
    expect(formSavingsAccount(depot, "create")).toBe(true);
    const stored = { accountType: "bank_cash", name: "Commerzbank" };
    expect(formSavingsAccount(stored, "edit")).toBe(false);
  });
});

describe("savingsActualParts", () => {
  const from = "2026-08-01";
  const to = "2026-08-31";

  it("counts a flagged Tagesgeld transfer and leaves it out of spending", () => {
    const bookings = [
      booking({
        id: "out",
        date: "2026-08-10",
        amount: 400,
        flow: "expense",
        accountId: GIRO,
        category: "Account transfer",
      }),
      booking({
        id: "in",
        date: "2026-08-10",
        amount: 400,
        flow: "income",
        accountId: DAY,
        category: "Account transfer",
      }),
    ];
    const parts = savingsActualParts({ bookings, accounts, from, to });
    expect(parts).toEqual({
      categoryAmount: 0,
      ownAccountAmount: 400,
      actual: 400,
    });
    expect(excludesFromBudgetTotals({ category: "Account transfer" })).toBe(
      true,
    );
  });

  it("does not count Giro to Giro", () => {
    const parts = savingsActualParts({
      bookings: [
        booking({
          id: "out",
          date: "2026-08-10",
          amount: 80,
          flow: "expense",
          accountId: GIRO,
          category: "Account transfer",
        }),
        booking({
          id: "in",
          date: "2026-08-10",
          amount: 80,
          flow: "income",
          accountId: GIRO_B,
          category: "Account transfer",
        }),
      ],
      accounts,
      from,
      to,
    });
    expect(parts.actual).toBe(0);
  });

  it("counts Savings to an untracked destination", () => {
    const parts = savingsActualParts({
      bookings: [
        booking({
          id: "save",
          date: "2026-08-12",
          amount: 250,
          flow: "expense",
          accountId: GIRO,
          category: SAVINGS_BUDGET_CATEGORY,
        }),
      ],
      accounts,
      from,
      to,
    });
    expect(parts).toEqual({
      categoryAmount: 250,
      ownAccountAmount: 0,
      actual: 250,
    });
  });

  it("reduces the actual when Tagesgeld pays back in the same month", () => {
    const parts = savingsActualParts({
      bookings: [
        booking({
          id: "in",
          date: "2026-08-04",
          amount: 400,
          flow: "income",
          accountId: DAY,
          category: "Account transfer",
        }),
        booking({
          id: "back",
          date: "2026-08-20",
          amount: 100,
          flow: "expense",
          accountId: DAY,
          category: "Account transfer",
        }),
      ],
      accounts,
      from,
      to,
    });
    expect(parts.ownAccountAmount).toBe(300);
    expect(parts.actual).toBe(300);
  });

  it("nets two Sparkonten to about zero", () => {
    const spark = accounts.map((account) =>
      account.id === DEPOT ? { ...account, savingsAccount: true } : account,
    );
    const parts = savingsActualParts({
      bookings: [
        booking({
          id: "out",
          date: "2026-08-08",
          amount: 100,
          flow: "expense",
          accountId: DAY,
          category: "Account transfer",
        }),
        booking({
          id: "in",
          date: "2026-08-08",
          amount: 100,
          flow: "income",
          accountId: DEPOT,
          category: "Account transfer",
        }),
      ],
      accounts: spark,
      from,
      to,
    });
    expect(parts.ownAccountAmount).toBe(0);
  });
});

describe("planSavingsSuggestions", () => {
  const legs: SavingsBooking[] = [
    booking({
      id: "e1",
      date: "2026-08-18",
      amount: 40,
      flow: "expense",
      accountId: GIRO,
      category: "Savings",
    }),
    booking({
      id: "i1",
      date: "2026-08-20",
      amount: 40,
      flow: "income",
      accountId: DAY,
      category: "Other Income",
    }),
    booking({
      id: "e2",
      date: "2026-08-02",
      amount: 40,
      flow: "expense",
      accountId: GIRO,
      category: "Savings",
    }),
    booking({
      id: "i2",
      date: "2026-08-02",
      amount: 40,
      flow: "income",
      accountId: DAY,
      category: "Other Income",
    }),
    booking({
      id: "e3",
      date: "2026-08-11",
      amount: 15,
      flow: "expense",
      accountId: GIRO,
      category: "Savings",
    }),
    booking({
      id: "i3",
      date: "2026-08-11",
      amount: 15,
      flow: "income",
      accountId: GIRO_B,
      category: "Other Income",
    }),
  ];

  it("changes nothing until a confirm, and similar stays on the same pair", () => {
    const before = legs.map((leg) => leg.category);
    const groups = planSavingsSuggestions({ legs, accounts });
    expect(legs.map((leg) => leg.category)).toEqual(before);
    const day = groups.find((group) => group.toAccountLabel === "Tagesgeld");
    const other = groups.find((group) => group.pairKey.endsWith(GIRO_B));
    expect(day?.leadExpenseId).toBe("e1");
    expect(day?.similarExpenseIds).toEqual(["e2"]);
    if (!day) throw new Error("missing Tagesgeld suggestion");
    expect(
      savingsSuggestionApplyIds(day, "one").map((row) => row.expenseId),
    ).toEqual(["e1"]);
    const similar = savingsSuggestionApplyIds(day, "similar");
    expect(similar.map((row) => row.expenseId)).toEqual(["e2"]);
    expect(similar.map((row) => row.expenseId)).not.toContain("e3");
    expect(other?.leadExpenseId).toBe("e3");
    expect(other?.similarExpenseIds).toEqual([]);
  });

  it("hides a dismissed pair and skips cleared legs", () => {
    const pairKey = `${GIRO}:${DAY}`;
    const hidden = planSavingsSuggestions({
      legs,
      accounts,
      dismissedPairKeys: [pairKey],
    });
    expect(hidden.some((group) => group.pairKey === pairKey)).toBe(false);
    const cleared = planSavingsSuggestions({
      legs: legs.map((leg) =>
        leg.id === "e3" ? { ...leg, cleared: true } : leg,
      ),
      accounts,
    });
    expect(cleared.some((group) => group.leadExpenseId === "e3")).toBe(false);
  });
});

describe("the same savings actual", () => {
  it("is what the Haushalt card, the budget line, Ask, and reports use", () => {
    const bookings: SavingsBooking[] = [
      booking({
        id: "pay",
        date: "2026-08-10",
        amount: 1000,
        flow: "income",
        accountId: GIRO,
        category: "Salary",
      }),
      booking({
        id: "save",
        date: "2026-08-12",
        amount: 300,
        flow: "expense",
        accountId: GIRO,
        category: "Savings",
      }),
      booking({
        id: "in",
        date: "2026-08-14",
        amount: 50,
        flow: "income",
        accountId: DAY,
        category: "Account transfer",
      }),
    ];
    const parts = savingsActualParts({
      bookings,
      accounts,
      from: "2026-08-02",
      to: "2026-08-31",
    });
    expect(parts.actual).toBe(350);

    const pack = buildCfoPack({
      asOf: "2026-08-31",
      cashOnHand: 0,
      accounts,
      actuals: bookings.map((row) => ({
        id: row.id,
        date: row.date,
        flow: row.flow,
        amount: row.amount,
        category: row.category ?? undefined,
        accountId: row.accountId,
      })),
    });
    expect(pack.savingsParts.d30.actual).toBe(parts.actual);
    expect(pack.savingsRate.d30).toBe(
      savingsRateFromActual(parts.actual, 1000),
    );

    expect(savingsCategoryDisplayActual("Savings", "expense", 300, parts)).toBe(
      parts.actual,
    );
    expect(
      savingsCategoryDisplayActual("Groceries", "expense", 20, parts),
    ).toBe(20);

    const csvRows: BankCsvTransactionRow[] = bookings.map((row) => ({
      id: row.id,
      date: row.date,
      description: "Synthetic",
      amount: row.amount,
      currency: "EUR",
      flow: row.flow,
      category: row.category ?? "",
      flags: [],
      accountId: row.accountId ?? undefined,
    }));
    expect(summarizeBankCsvRows(csvRows, accounts).savingsRatePct).toBe(
      savingsRateFromActual(parts.actual, 1000),
    );
  });
});
