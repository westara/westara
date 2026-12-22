import { describe, expect, it } from "vitest";

import { buildCfoPack } from "@/lib/captain/ai/cfo-pack-shared";
import {
  buildBudgetCompanionNudgeDrafts,
  summarizeBudgetCompanionAudit,
} from "@/lib/captain/budget/budget-companion-nudges-shared";

const asOf = "2026-08-15";

describe("buildBudgetCompanionNudgeDrafts", () => {
  it("nudges budget pace when variable spend share leads the month", () => {
    const drafts = buildBudgetCompanionNudgeDrafts({
      surface: "budget",
      scopeKey: "me",
      asOf,
      today: new Date("2026-08-22T12:00:00Z"),
      viewYear: 2026,
      viewMonth: 8,
      budgetRows: [
        {
          id: "1",
          year: 2026,
          month: 8,
          category: "Rent",
          flow: "expense",
          entryKind: "fixed",
          recurrence: null,
          planned: 1000,
          actual: 1000,
          variance: 0,
          notes: null,
        },
        {
          id: "2",
          year: 2026,
          month: 8,
          category: "Groceries",
          flow: "expense",
          entryKind: "variable",
          recurrence: null,
          planned: 400,
          actual: 900,
          variance: -500,
          notes: null,
        },
      ],
    });
    expect(drafts.some((d) => d.copyKey === "budgetPace")).toBe(true);
  });

  it("skips budget pace when only fixed lines drive spend", () => {
    const drafts = buildBudgetCompanionNudgeDrafts({
      surface: "budget",
      scopeKey: "me",
      asOf: "2026-10-01",
      today: new Date("2026-10-01T12:00:00Z"),
      viewYear: 2026,
      viewMonth: 10,
      budgetRows: [
        {
          id: "rent",
          year: 2026,
          month: 10,
          category: "Rent",
          flow: "expense",
          entryKind: "fixed",
          recurrence: null,
          planned: 1000,
          actual: 700,
          variance: -300,
          notes: null,
        },
      ],
    });
    expect(drafts.some((d) => d.copyKey === "budgetPace")).toBe(false);
  });

  it("uses today for stale age when asOf is month-end", () => {
    const drafts = buildBudgetCompanionNudgeDrafts({
      surface: "spend",
      scopeKey: "me",
      asOf: "2026-10-31",
      today: new Date("2026-10-08T12:00:00Z"),
      viewYear: 2026,
      viewMonth: 10,
      transactions: [{ date: "2026-09-17", category: "Rent", flow: "expense" }],
    });
    const stale = drafts.find((d) => d.copyKey === "staleBookings");
    expect(stale?.nudgeDays).toBe(21);
  });

  it("nudges uncategorized backlog on spend surface", () => {
    const transactions = Array.from({ length: 10 }, (_, i) => ({
      date: `2026-08-${String(i + 1).padStart(2, "0")}`,
      category: "Other",
      flow: "expense",
    }));
    const drafts = buildBudgetCompanionNudgeDrafts({
      surface: "spend",
      scopeKey: "me",
      asOf,
      today: new Date("2026-08-15T12:00:00Z"),
      transactions,
    });
    expect(drafts.some((d) => d.copyKey === "uncategorizedBacklog")).toBe(true);
  });

  it("nudges stale bookings when newest line is old", () => {
    const drafts = buildBudgetCompanionNudgeDrafts({
      surface: "spend",
      scopeKey: "me",
      asOf,
      today: new Date("2026-08-15T12:00:00Z"),
      viewYear: 2026,
      viewMonth: 8,
      transactions: [{ date: "2026-07-01", category: "Rent", flow: "expense" }],
    });
    expect(drafts.some((d) => d.copyKey === "staleBookings")).toBe(true);
  });

  it("nudges stale bookings from audit actuals when the viewed month has no lines", () => {
    const drafts = buildBudgetCompanionNudgeDrafts({
      surface: "spend",
      scopeKey: "me",
      asOf: "2026-10-08",
      today: new Date("2026-10-08T12:00:00Z"),
      viewYear: 2026,
      viewMonth: 10,
      transactions: [],
      audit: summarizeBudgetCompanionAudit(
        [
          {
            date: "2026-09-15",
            flow: "expense",
            amount: 900,
            category: "Rent",
          },
        ],
        "2026-10-08",
      ),
    });
    expect(drafts.some((d) => d.copyKey === "staleBookings")).toBe(true);
  });

  it("does not nudge stale bookings when newest line is today in the current month", () => {
    const drafts = buildBudgetCompanionNudgeDrafts({
      surface: "spend",
      scopeKey: "me",
      asOf: "2026-10-08",
      today: new Date("2026-10-08T12:00:00Z"),
      viewYear: 2026,
      viewMonth: 10,
      transactions: [{ date: "2026-10-08", category: "Rent", flow: "expense" }],
    });
    expect(drafts.some((d) => d.copyKey === "staleBookings")).toBe(false);
  });

  it("reports correct stale age for a gap in the current month", () => {
    const drafts = buildBudgetCompanionNudgeDrafts({
      surface: "spend",
      scopeKey: "me",
      asOf: "2026-10-08",
      today: new Date("2026-10-08T12:00:00Z"),
      viewYear: 2026,
      viewMonth: 10,
      transactions: [{ date: "2026-09-17", category: "Rent", flow: "expense" }],
    });
    const stale = drafts.find((d) => d.copyKey === "staleBookings");
    expect(stale?.nudgeDays).toBe(21);
  });

  it("skips stale bookings for a past month view", () => {
    const drafts = buildBudgetCompanionNudgeDrafts({
      surface: "spend",
      scopeKey: "me",
      asOf: "2026-08-31",
      today: new Date("2026-10-08T12:00:00Z"),
      viewYear: 2026,
      viewMonth: 8,
      transactions: [{ date: "2026-07-01", category: "Rent", flow: "expense" }],
    });
    expect(drafts.some((d) => d.copyKey === "staleBookings")).toBe(false);
  });

  it("skips budget pace when plan is nearly on track", () => {
    const drafts = buildBudgetCompanionNudgeDrafts({
      surface: "budget",
      scopeKey: "me",
      asOf,
      today: new Date("2026-08-15T12:00:00Z"),
      budgetRows: [
        {
          year: 2026,
          month: 8,
          category: "Rent",
          flow: "expense",
          planned: 1000,
          actual: 400,
          variance: -600,
          notes: null,
          entryKind: "fixed",
          recurrence: null,
          id: "2",
        },
      ],
    });
    expect(drafts.some((d) => d.copyKey === "budgetPace")).toBe(false);
  });
});

describe("summarizeBudgetCompanionAudit", () => {
  const asOf = "2026-11-20";
  // Two bookings this quarter, none last quarter: a new recurring payee.
  const gym = [
    {
      date: "2026-10-03",
      payee: "Fitness Club Nord",
      flow: "expense",
      amount: 60,
      category: "Leisure",
    },
    {
      date: "2026-11-03",
      payee: "Fitness Club Nord",
      flow: "expense",
      amount: 60,
      category: "Leisure",
    },
    {
      date: "2026-09-12",
      payee: "Bakery",
      flow: "expense",
      amount: 4,
      category: "Groceries",
    },
  ] as const;

  it("keeps only what the hints read: newest date and the top new payee", () => {
    const summary = summarizeBudgetCompanionAudit(gym, asOf);
    const top = buildCfoPack({ asOf, cashOnHand: 0, actuals: gym })
      .newRecurring[0];
    expect(summary.newestDate).toBe("2026-11-03");
    expect(top).toBeDefined();
    expect(summary.newRecurring).toEqual({
      payee: top?.payee,
      amount: top?.amount,
    });
  });

  it("is empty without bookings", () => {
    expect(summarizeBudgetCompanionAudit([], asOf)).toEqual({
      newestDate: null,
      newRecurring: null,
    });
  });

  it("drives the Verträge new-recurring hint", () => {
    const drafts = buildBudgetCompanionNudgeDrafts({
      surface: "contracts",
      scopeKey: "me",
      asOf,
      today: new Date(`${asOf}T12:00:00Z`),
      audit: summarizeBudgetCompanionAudit(gym, asOf),
    });
    const hint = drafts.find((d) => d.copyKey === "newRecurring");
    const payee = summarizeBudgetCompanionAudit(gym, asOf).newRecurring?.payee;
    expect(hint?.nudgePayee).toBe(payee);
    // The link shows that payee's bookings, not the Verträge page it sits on.
    const href = new URL(hint?.href ?? "", "https://westara.test");
    expect(href.pathname).toBe("/budget/spend");
    expect([...href.searchParams.values()]).toContain(payee);
    expect(href.searchParams.get("month")).toBe("all");
    expect(href.hash).toBe("#budget-transactions-inbox");
  });

  it("skips the hint below the quarter minimum", () => {
    const small = gym.map((row) => ({ ...row, amount: 5 }));
    const drafts = buildBudgetCompanionNudgeDrafts({
      surface: "contracts",
      scopeKey: "me",
      asOf,
      today: new Date(`${asOf}T12:00:00Z`),
      audit: summarizeBudgetCompanionAudit(small, asOf),
    });
    expect(drafts.some((d) => d.copyKey === "newRecurring")).toBe(false);
  });
});
