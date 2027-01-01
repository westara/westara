import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { savingsGoalWriteSchema } from "@/lib/captain/budget/savings-goal-api-shared";
import {
  dateParts,
  FREE_SAVINGS_GOALS,
  goalMatchesPersonFilter,
  isSavingsGoalPot,
  PAID_SAVINGS_GOALS,
  pickBridgeSavingsGoal,
  rankBridgeSavingsGoals,
  savingsGoalLimit,
  savingsGoalPaceTick,
  savingsGoalPotLines,
  savingsGoalProgress,
  savingsGoalSharing,
  wholeMonthsLeft,
} from "@/lib/captain/budget/savings-goals-shared";

describe("savingsGoalPotLines", () => {
  const accounts = new Map([
    [
      "cash",
      {
        id: "cash",
        accountType: "bank_cash",
        totalValue: 8000.126,
      },
    ],
    [
      "depot",
      {
        id: "depot",
        accountType: "bank_portfolio",
        totalValue: 4800,
      },
    ],
    [
      "broker",
      {
        id: "broker",
        accountType: "bank_cash",
        totalValue: 100,
        hasEtoroConnect: true,
      },
    ],
  ]);

  it("opens cash on Actuals and a depot on Verlauf, with a balance only when asked", () => {
    const lines = savingsGoalPotLines({
      links: [
        { accountId: "cash", name: "Tagesgeld" },
        { accountId: "depot", name: "Festgeld" },
      ],
      accountsById: accounts,
      includeBalance: true,
    });
    expect(lines).toEqual([
      {
        id: "cash",
        name: "Tagesgeld",
        balance: 8000.13,
        href: "/budget/spend?month=all&accountId=cash",
      },
      {
        id: "depot",
        name: "Festgeld",
        balance: 4800,
        href: "/log?accountId=depot",
      },
    ]);
    expect(
      savingsGoalPotLines({
        links: [{ accountId: "broker", name: "eToro" }],
        accountsById: accounts,
        includeBalance: false,
      })[0],
    ).toMatchObject({ balance: null, href: "/log?accountId=broker" });
  });

  it("keeps a missing account as a name without a ledger link", () => {
    expect(
      savingsGoalPotLines({
        links: [{ accountId: "gone", name: "Alt" }],
        accountsById: accounts,
        includeBalance: true,
      }),
    ).toEqual([{ id: "gone", name: "Alt", balance: null, href: null }]);
  });
});

describe("savingsGoalProgress", () => {
  it("shows 65% and 350 € a month for 3.900 of 6.000 in six months", () => {
    const progress = savingsGoalProgress({
      current: 3900,
      target: 6000,
      today: "2026-10-25",
      targetDate: "2027-04-25",
    });
    expect(wholeMonthsLeft("2026-10-25", "2027-04-25")).toBe(6);
    expect(progress.percent).toBe(65);
    expect(progress.perMonth).toBe(350);
    expect(progress.status).toBe("on_track");
    expect(progress.lump).toBeNull();
  });

  it("rounds the monthly amount up to whole euros", () => {
    const progress = savingsGoalProgress({
      current: 3899.5,
      target: 6000,
      today: "2026-10-25",
      targetDate: "2027-04-25",
    });
    expect(progress.perMonth).toBe(351);
  });

  it("shows reached when the target drops to the balance", () => {
    const progress = savingsGoalProgress({
      current: 3900,
      target: 3000,
      today: "2026-10-25",
      targetDate: "2027-04-25",
    });
    expect(progress.status).toBe("reached");
    expect(progress.percent).toBe(100);
    expect(progress.perMonth).toBeNull();
  });

  it("shows date passed and no negative month", () => {
    const progress = savingsGoalProgress({
      current: 1000,
      target: 6000,
      today: "2026-10-25",
      targetDate: "2026-06-01",
    });
    expect(progress.status).toBe("date_passed");
    expect(progress.perMonth).toBeNull();
    expect(progress.monthsLeft).toBeNull();
    expect(progress.percent).toBe(17);
  });

  it("keeps a same-month date as one lump, not a per-month figure", () => {
    const progress = savingsGoalProgress({
      current: 3900,
      target: 6000,
      today: "2026-10-25",
      targetDate: "2026-10-31",
    });
    expect(progress.status).toBe("on_track");
    expect(progress.perMonth).toBeNull();
    expect(progress.lump).toBe(2100);
  });

  it("does not paint 100% before the balance meets the target", () => {
    const progress = savingsGoalProgress({
      current: 5990,
      target: 6000,
      today: "2026-10-25",
      targetDate: null,
    });
    expect(progress.percent).toBe(99);
    expect(progress.status).toBe("on_track");
  });
});

describe("savings goal pots, filter, and cap", () => {
  it("offers every cash account, and a depot only when it is for saving", () => {
    expect(
      isSavingsGoalPot({
        accountType: "bank_cash",
        name: "Festgeld DKB",
        savingsAccount: null,
        isActive: true,
      }),
    ).toBe(true);
    expect(
      isSavingsGoalPot({
        accountType: "bank_portfolio",
        name: "Trade Republic",
        savingsAccount: null,
      }),
    ).toBe(false);
    expect(
      isSavingsGoalPot({
        accountType: "bank_portfolio",
        name: "Trade Republic",
        savingsAccount: true,
      }),
    ).toBe(true);
    expect(
      isSavingsGoalPot({
        accountType: "bank_cash",
        name: "Girokonto",
        savingsAccount: false,
      }),
    ).toBe(true);
    expect(
      isSavingsGoalPot({
        accountType: "bank_cash",
        name: "Girokonto",
        isActive: false,
      }),
    ).toBe(false);
    expect(
      isSavingsGoalPot({
        accountType: "bank_portfolio",
        name: "Sparbuch Depot",
        savingsAccount: false,
      }),
    ).toBe(false);
    expect(
      isSavingsGoalPot({
        accountType: "loan",
        name: "Sparkonto",
        savingsAccount: true,
      }),
    ).toBe(false);
  });

  it("hides a goal that only uses another person's accounts", () => {
    expect(
      goalMatchesPersonFilter({
        accountOwnerIds: ["person-y"],
        filterUserIds: ["person-x"],
        filterKind: "person",
      }),
    ).toBe(false);
    expect(
      goalMatchesPersonFilter({
        accountOwnerIds: ["person-x", "person-y"],
        filterUserIds: ["person-x"],
        filterKind: "me",
      }),
    ).toBe(true);
    expect(
      goalMatchesPersonFilter({
        accountOwnerIds: [],
        filterUserIds: ["person-x", "person-y"],
        filterKind: "all",
      }),
    ).toBe(true);
  });

  it("names the other goal that counts the same money", () => {
    const iceland = { id: "1", name: "iceland", accountIds: ["giro"] };
    const uk = { id: "2", name: "uk", accountIds: ["giro"] };
    const car = { id: "3", name: "car", accountIds: ["fest"] };
    const goals = [iceland, uk, car];
    expect(savingsGoalSharing(goals, iceland)).toEqual({
      count: 1,
      goal: "uk",
      whole: true,
    });
    expect(savingsGoalSharing(goals, car)).toBeNull();
  });

  it("says part of the money when only some accounts are shared", () => {
    const home = { id: "1", name: "home", accountIds: ["giro", "tages"] };
    const goals = [
      home,
      { id: "2", name: "uk", accountIds: ["giro"] },
      { id: "3", name: "car", accountIds: ["giro", "tages"] },
    ];
    expect(savingsGoalSharing(goals, home)).toEqual({
      count: 2,
      goal: "uk",
      whole: false,
    });
  });

  it("caps Free at 1 and every other tarif at 20", () => {
    expect(savingsGoalLimit({ planId: "saas_free", billingMode: "none" })).toBe(
      FREE_SAVINGS_GOALS,
    );
    expect(
      savingsGoalLimit({ planId: "saas_free", billingMode: "trial" }),
    ).toBe(PAID_SAVINGS_GOALS);
    expect(savingsGoalLimit({ planId: "saas_pro" })).toBe(PAID_SAVINGS_GOALS);
    expect(savingsGoalLimit({ planId: "saas_family" })).toBe(
      PAID_SAVINGS_GOALS,
    );
    expect(savingsGoalLimit({ planId: "sovereign_full" })).toBe(
      PAID_SAVINGS_GOALS,
    );
  });
});

describe("savings goal target date", () => {
  const accountId = "00000000-0000-4000-8000-000000000001";

  it("rejects a day that is not on the calendar", () => {
    expect(dateParts("2026-02-31")).toBeNull();
    expect(dateParts("2026-04-30")).toEqual({
      year: 2026,
      month: 4,
      day: 30,
    });
    const parsed = savingsGoalWriteSchema.safeParse({
      name: "Notgroschen",
      targetAmount: 1000,
      targetDate: "2026-02-31",
      accountIds: [accountId],
    });
    expect(parsed.success).toBe(false);
  });

  it("accepts a kind and refuses a free-text picture", () => {
    const accountId = "00000000-0000-4000-8000-000000000001";
    expect(
      savingsGoalWriteSchema.safeParse({
        name: "Urlaub",
        targetAmount: 1000,
        kind: "holiday",
        accountIds: [accountId],
      }).success,
    ).toBe(true);
    expect(
      savingsGoalWriteSchema.safeParse({
        name: "Urlaub",
        targetAmount: 1000,
        kind: "beach",
        accountIds: [accountId],
      }).success,
    ).toBe(false);
  });
});

describe("savingsGoalPaceTick", () => {
  it("sits halfway across a ten-day span", () => {
    expect(
      savingsGoalPaceTick({
        today: "2026-01-06",
        startedOn: "2026-01-01",
        targetDate: "2026-01-11",
        status: "on_track",
      }),
    ).toBe(50);
  });

  it("hides the tick at the start, at the end, and once the goal is settled", () => {
    expect(
      savingsGoalPaceTick({
        today: "2026-01-01",
        startedOn: "2026-01-01",
        targetDate: "2026-01-11",
        status: "on_track",
      }),
    ).toBeNull();
    expect(
      savingsGoalPaceTick({
        today: "2026-01-11",
        startedOn: "2026-01-01",
        targetDate: "2026-01-11",
        status: "on_track",
      }),
    ).toBeNull();
    expect(
      savingsGoalPaceTick({
        today: "2026-01-06",
        startedOn: "2026-01-01",
        targetDate: "2026-01-11",
        status: "reached",
      }),
    ).toBeNull();
    expect(
      savingsGoalPaceTick({
        today: "2026-01-06",
        startedOn: "2026-01-11",
        targetDate: "2026-01-01",
        status: "on_track",
      }),
    ).toBeNull();
  });
});

describe("savings goal writes", () => {
  const root = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../..",
  );

  it("locks the creator cap and refuses another member's row", () => {
    const source = readFileSync(
      path.join(root, "lib/captain/budget/savings-goals.ts"),
      "utf8",
    );
    expect(source).toContain("canWriteHouseholdLedgerRow");
    expect(source).toContain("pg_advisory_xact_lock");
    expect(source).toContain("eq(savingsGoals.userId, userId)");
    expect(source).toContain("userId: ownerUserId");
    const migration = readFileSync(
      path.join(root, "db/migrations/0195_savings_goals_writer.sql"),
      "utf8",
    );
    expect(migration).toContain(
      '"savings_goals"."user_id" = (select captain.uid())\n    AND (',
    );
    expect(migration).toContain(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "savings_goals" TO captain_app',
    );
    expect(migration).toContain(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "savings_goal_accounts" TO captain_app',
    );
  });
});

function glance(overrides: {
  id: string;
  name: string;
  status: "on_track" | "reached" | "date_passed";
  targetDate: string | null;
  percent?: number;
}) {
  return {
    current: 100,
    target: 1000,
    currency: "EUR",
    balanceIncomplete: false,
    percent: 10,
    ...overrides,
  };
}

describe("pickBridgeSavingsGoal", () => {
  it("returns null when there is no goal", () => {
    expect(pickBridgeSavingsGoal([])).toBeNull();
  });

  it("picks the nearest open date and marks the rest", () => {
    const picked = pickBridgeSavingsGoal([
      glance({
        id: "later",
        name: "Later",
        status: "on_track",
        targetDate: "2027-08-01",
      }),
      glance({
        id: "soon",
        name: "Soon",
        status: "on_track",
        targetDate: "2026-12-01",
      }),
      glance({
        id: "open",
        name: "Open",
        status: "on_track",
        targetDate: null,
        percent: 1,
      }),
    ]);
    expect(picked?.id).toBe("soon");
    expect(picked?.more).toBe(true);
  });

  it("uses an undated open goal when no date is still ahead", () => {
    const picked = pickBridgeSavingsGoal([
      glance({
        id: "far",
        name: "Far",
        status: "on_track",
        targetDate: null,
        percent: 80,
      }),
      glance({
        id: "near",
        name: "Near",
        status: "on_track",
        targetDate: null,
        percent: 20,
      }),
    ]);
    expect(picked?.id).toBe("near");
    expect(picked?.more).toBe(true);
  });

  it("falls through a missed date to a reached goal only after that", () => {
    const missed = pickBridgeSavingsGoal([
      glance({
        id: "old",
        name: "Old",
        status: "date_passed",
        targetDate: "2025-01-01",
      }),
      glance({
        id: "recent",
        name: "Recent",
        status: "date_passed",
        targetDate: "2026-06-01",
      }),
      glance({
        id: "done",
        name: "Done",
        status: "reached",
        targetDate: "2026-01-01",
      }),
    ]);
    expect(missed?.id).toBe("recent");
    const onlyReached = pickBridgeSavingsGoal([
      glance({
        id: "b",
        name: "Beta",
        status: "reached",
        targetDate: null,
      }),
      glance({
        id: "a",
        name: "Alpha",
        status: "reached",
        targetDate: null,
      }),
    ]);
    expect(onlyReached?.id).toBe("a");
    expect(onlyReached?.more).toBe(true);
  });

  it("ranks open dates, then undated, then missed, then reached", () => {
    const ranked = rankBridgeSavingsGoals([
      glance({
        id: "done",
        name: "Done",
        status: "reached",
        targetDate: null,
      }),
      glance({
        id: "later",
        name: "Later",
        status: "on_track",
        targetDate: "2027-08-01",
      }),
      glance({
        id: "soon",
        name: "Soon",
        status: "on_track",
        targetDate: "2026-12-01",
      }),
      glance({
        id: "open",
        name: "Open",
        status: "on_track",
        targetDate: null,
        percent: 10,
      }),
      glance({
        id: "missed",
        name: "Missed",
        status: "date_passed",
        targetDate: "2026-01-01",
      }),
    ]);
    expect(ranked.map((goal) => goal.id)).toEqual([
      "soon",
      "later",
      "open",
      "missed",
      "done",
    ]);
  });
});
