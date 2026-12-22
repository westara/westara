import { describe, expect, it } from "vitest";

import {
  budgetRuleAuditNeedsLook,
  computeBudgetRuleAudit,
  computeBudgetRulesAnalytics,
  computeBudgetRulesRecentAnalytics,
  recentWindowStartIso,
  shouldSurfaceSuggestOpportunity,
  summarizeAutopilotFunnelFromAuditCounts,
} from "@/lib/captain/budget/budget-rules-analytics-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

const rule: BudgetRuleRow = {
  id: "r1",
  payeeContains: "rewe",
  amountMin: null,
  amountMax: null,
  category: "Groceries",
  flow: "expense",
  priority: 100,
  lastAppliedAt: "2026-07-01T10:00:00.000Z",
  createdAt: "2026-06-01T10:00:00.000Z",
};

function tx(
  partial: Partial<BudgetTransactionRow> & Pick<BudgetTransactionRow, "id">,
): BudgetTransactionRow {
  return {
    date: "2026-07-05",
    payee: "REWE Markt",
    amount: 42,
    flow: "expense",
    category: "Groceries",
    notes: null,
    accountId: null,
    statementId: null,
    importHash: null,
    importNote: null,
    cleared: false,
    transferPairId: null,
    createdAt: "2026-07-05T10:00:00.000Z",
    updatedAt: "2026-07-05T10:00:00.000Z",
    ...partial,
  };
}

describe("computeBudgetRulesAnalytics", () => {
  it("computes hit rate, gaps, and top payees", () => {
    const analytics = computeBudgetRulesAnalytics(
      [rule],
      [
        tx({ id: "t1", payee: "REWE Markt" }),
        tx({ id: "t2", payee: "REWE Markt" }),
        tx({ id: "t3", payee: "Unknown Shop", category: "Shopping" }),
        tx({
          id: "t4",
          payee: "Unknown Shop",
          category: "Shopping",
          date: "2026-07-06",
        }),
      ],
      2026,
      7,
    );

    expect(analytics.totalTransactions).toBe(4);
    expect(analytics.ruleAssistedCount).toBe(2);
    expect(analytics.uncoveredCount).toBe(2);
    expect(analytics.hitRatePct).toBe(50);
    expect(analytics.ruleCount).toBe(1);
    expect(analytics.topPayees[0]?.payee).toBe("REWE Markt");
    expect(analytics.opportunityPayees[0]?.payee).toBe("Unknown Shop");
    expect(analytics.opportunityPayees[0]?.count).toBe(2);
  });

  it("clusters Girocard slips as one Autopilot payee", () => {
    const analytics = computeBudgetRulesAnalytics(
      [rule],
      [
        tx({
          id: "s1",
          payee: "REWE SAGT DANKE. 40000001/Musterweg\nKartenzahlung",
        }),
        tx({
          id: "s2",
          payee: "REWE SAGT DANKE. 44400003/Louis-Appi/Fra\nKartenzahlung",
        }),
      ],
      2026,
      7,
    );
    expect(analytics.topPayees).toHaveLength(1);
    expect(analytics.topPayees[0]?.payee).toBe("REWE SAGT DANKE");
    expect(analytics.topPayees[0]?.count).toBe(2);
  });

  it("clusters Empfänger + remittance Abo variants as one payee", () => {
    const analytics = computeBudgetRulesAnalytics(
      [],
      [
        tx({
          id: "a1",
          payee:
            "Stadtwerke Verkehrsgesellschaft mbH\nAbo 123456-2-082026-1 V-123456-2",
          category: "Subscriptions",
        }),
        tx({
          id: "a2",
          payee: "Abo 123456-2-072026-1 V-123456-2",
          category: "Subscriptions",
        }),
      ],
      2026,
      7,
    );
    expect(analytics.opportunityPayees).toHaveLength(1);
    expect(analytics.opportunityPayees[0]?.payee).toBe("abo 123456");
    expect(analytics.opportunityPayees[0]?.count).toBe(2);
  });

  it("computes month-over-month hit rate delta", () => {
    const analytics = computeBudgetRulesAnalytics(
      [rule],
      [
        // June: 0% (uncovered only)
        tx({
          id: "j1",
          date: "2026-06-10",
          payee: "Cafe X",
          category: "Restaurants",
        }),
        // July: 100% rewe covered
        tx({ id: "t1", date: "2026-07-05", payee: "REWE Markt" }),
        tx({ id: "t2", date: "2026-07-06", payee: "REWE Süd" }),
      ],
      2026,
      7,
    );
    expect(analytics.hitRatePct).toBe(100);
    expect(analytics.previousHitRatePct).toBe(0);
    expect(analytics.hitRateDeltaPct).toBe(100);
  });
});

describe("shouldSurfaceSuggestOpportunity", () => {
  it("surfaces when opportunity payees exist", () => {
    expect(
      shouldSurfaceSuggestOpportunity({
        totalTransactions: 10,
        hitRatePct: 80,
        uncoveredCount: 2,
        opportunityPayees: [
          { payee: "Shell", count: 3, category: "Transport" },
        ],
      }),
    ).toBe(true);
  });

  it("stays quiet on tiny ledgers", () => {
    expect(
      shouldSurfaceSuggestOpportunity({
        totalTransactions: 2,
        hitRatePct: 0,
        uncoveredCount: 2,
        opportunityPayees: [],
      }),
    ).toBe(false);
  });
});

describe("summarizeAutopilotFunnelFromAuditCounts", () => {
  it("returns null when no funnel events", () => {
    expect(
      summarizeAutopilotFunnelFromAuditCounts(new Map()).message,
    ).toBeNull();
  });

  it("summarizes shown and accepted", () => {
    const map = new Map([
      ["budget.rules.suggest_shown", 3],
      ["budget.rules.suggest_accepted", 1],
    ]);
    const result = summarizeAutopilotFunnelFromAuditCounts(map);
    expect(result.shown).toBe(3);
    expect(result.accepted).toBe(1);
    expect(result.message).toMatch(/3 suggest/);
    expect(result.message).toMatch(/1 accept/);
  });
});

describe("computeBudgetRulesRecentAnalytics (Rules page, last 90 days)", () => {
  it("counts bookings inside the 90-day window across month borders", () => {
    // 2026-12-11 → window starts 2026-09-13 (90 days inclusive).
    const analytics = computeBudgetRulesRecentAnalytics(
      [rule],
      [
        tx({ id: "before", date: "2026-09-12" }),
        tx({ id: "first-day", date: "2026-09-13" }),
        tx({ id: "october", date: "2026-10-20" }),
        tx({ id: "today", date: "2026-12-11" }),
        tx({ id: "future", date: "2026-12-12" }),
        tx({ id: "unsorted", date: "2026-11-02", payee: "Unknown shop" }),
      ],
      "2026-12-11",
    );
    expect(analytics.windowDays).toBe(90);
    expect(analytics.totalTransactions).toBe(4);
    expect(analytics.ruleAssistedCount).toBe(3);
    expect(analytics.uncoveredCount).toBe(1);
    expect(analytics.hitRatePct).toBe(75);
    expect(analytics.hitRateDeltaPct).toBeNull();
  });

  it("counts a rule's bookings from all time, the window only for coverage", () => {
    // A yearly payment from January: outside the 90 days, still this rule's.
    const analytics = computeBudgetRulesRecentAnalytics(
      [rule],
      [
        tx({ id: "january", date: "2026-01-05" }),
        tx({ id: "october", date: "2026-10-20" }),
      ],
      "2026-12-11",
    );
    expect(analytics.totalTransactions).toBe(1);
    expect(analytics.ruleAudit?.[rule.id]?.matches).toBe(2);
  });

  it("returns no rate when the window has no bookings", () => {
    const analytics = computeBudgetRulesRecentAnalytics(
      [rule],
      [tx({ id: "old", date: "2026-01-05" })],
      "2026-12-11",
    );
    expect(analytics.totalTransactions).toBe(0);
    expect(analytics.hitRatePct).toBeNull();
  });

  it("keeps the calendar-month read unchanged (windowDays null)", () => {
    const analytics = computeBudgetRulesAnalytics(
      [rule],
      [tx({ id: "a", date: "2026-07-05" })],
      2026,
      7,
    );
    expect(analytics.windowDays).toBeNull();
    expect(analytics.totalTransactions).toBe(1);
  });
});

describe("recent window helpers", () => {
  it("starts 89 days before today, across a year border", () => {
    expect(recentWindowStartIso("2026-12-11", 90)).toBe("2026-09-13");
    expect(recentWindowStartIso("2027-01-15", 90)).toBe("2026-10-18");
  });
});

describe("computeBudgetRuleAudit (Rules list counts)", () => {
  const broad: BudgetRuleRow = { ...rule, id: "broad", payeeContains: "rewe" };
  const narrow: BudgetRuleRow = {
    ...rule,
    id: "narrow",
    payeeContains: "rewe to go",
    category: "Restaurants",
  };

  it("puts every match in one bucket: sorted, not applied, or taken", () => {
    const audit = computeBudgetRuleAudit(
      [broad, narrow],
      [
        tx({ id: "a", payee: "REWE Markt" }),
        tx({ id: "b", payee: "REWE Markt", category: "Restaurants" }),
        tx({ id: "c", payee: "REWE to go", category: "Restaurants" }),
        tx({ id: "d", payee: "REWE to go", category: "Groceries" }),
        tx({ id: "e", payee: "Aldi" }),
      ],
    );
    // The longer needle ranks first, so it wins "REWE to go".
    expect(audit.narrow).toEqual({
      matches: 2,
      sorted: 1,
      notApplied: 1,
      taken: 0,
      takenBy: {},
    });
    expect(audit.broad).toEqual({
      matches: 4,
      sorted: 1,
      notApplied: 1,
      taken: 2,
      takenBy: { narrow: 2 },
    });
    for (const stats of Object.values(audit)) {
      expect(stats.sorted + stats.notApplied + stats.taken).toBe(stats.matches);
    }
  });

  it("counts flow and amount band like the live matcher", () => {
    const banded: BudgetRuleRow = { ...rule, id: "band", amountMax: 50 };
    const audit = computeBudgetRuleAudit(
      [banded],
      [
        tx({ id: "in-band", amount: 40 }),
        tx({ id: "above", amount: 80 }),
        tx({ id: "income", flow: "income", category: "Refunds" }),
      ],
    );
    expect(audit.band?.matches).toBe(1);
  });

  it("gives zeros to a rule nothing matched", () => {
    const audit = computeBudgetRuleAudit(
      [rule],
      [tx({ id: "x", payee: "Lidl" })],
    );
    expect(audit.r1).toEqual({
      matches: 0,
      sorted: 0,
      notApplied: 0,
      taken: 0,
      takenBy: {},
    });
  });

  it("flags not-applied matches and fully shadowed rules, not partial overlap", () => {
    const base = {
      matches: 4,
      sorted: 2,
      notApplied: 0,
      taken: 2,
      takenBy: {},
    };
    expect(budgetRuleAuditNeedsLook(base)).toBe(false);
    expect(
      budgetRuleAuditNeedsLook({ ...base, notApplied: 1, sorted: 1 }),
    ).toBe(true);
    expect(budgetRuleAuditNeedsLook({ ...base, sorted: 0, taken: 4 })).toBe(
      true,
    );
    expect(
      budgetRuleAuditNeedsLook({ ...base, matches: 0, sorted: 0, taken: 0 }),
    ).toBe(false);
    expect(budgetRuleAuditNeedsLook(undefined)).toBe(false);
  });

  it("ships with the 90-day read and not with the month read", () => {
    const recent = computeBudgetRulesRecentAnalytics(
      [rule],
      [tx({ id: "t", date: "2026-12-01" })],
      "2026-12-11",
    );
    expect(recent.ruleAudit?.r1?.sorted).toBe(1);
    const month = computeBudgetRulesAnalytics([rule], [], 2026, 7);
    expect(month.ruleAudit).toBeNull();
  });
});
