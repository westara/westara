/**
 * TEST-ONLY baseline for Smart Rules P1 (STEP 0).
 * Measures today's matcher. The local comparator is the approved D2 spec,
 * not product code. No database. No production data.
 */
import { describe, expect, it } from "vitest";

import {
  art9RuleSuggestClusterHitsMatcher,
  filterExistingRulesForXaiOutbound,
} from "@/lib/captain/ai/art9-xai-outbound-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import { groupExactDuplicateBudgetRules } from "@/lib/captain/budget/budget-rule-conflicts-shared";
import {
  type BudgetRuleRow,
  findMatchingBudgetRule,
  normalizeRulePattern,
} from "@/lib/captain/budget/budget-rules-shared";
import type { BudgetRuleSuggestCluster } from "@/lib/captain/budget/budget-rules-suggest-engine-shared";
import {
  budgetRulesZustandWindowStart,
  scoreBudgetRulesZustand,
} from "@/lib/captain/budget/budget-rules-zustand-shared";

const TODAY = "2026-10-11";
const WINDOW_START = "2026-07-13";
const UNCATEGORIZED = "Other";

type FixtureTx = {
  id: string;
  date: string;
  payee: string;
  amount: number;
  flow: "income" | "expense";
  category: string;
  truth: string;
  splitRole?: "identity" | "leg" | null;
};

type Household = {
  id: string;
  rules: BudgetRuleRow[];
  txs: FixtureTx[];
};

function rule(
  partial: Partial<BudgetRuleRow> &
    Pick<BudgetRuleRow, "id" | "payeeContains" | "category">,
): BudgetRuleRow {
  return {
    id: partial.id,
    payeeContains: partial.payeeContains,
    amountMin: partial.amountMin ?? null,
    amountMax: partial.amountMax ?? null,
    category: partial.category,
    displayPayee: partial.displayPayee ?? null,
    flow: partial.flow ?? "expense",
    priority: partial.priority ?? 100,
    lastAppliedAt: partial.lastAppliedAt ?? null,
    createdAt: partial.createdAt ?? "2026-01-01T00:00:00.000Z",
    source: partial.source ?? "user",
  };
}

function tx(partial: FixtureTx): FixtureTx {
  return partial;
}

/** Approved D2 order. Account constraint is P2 and has no column, so it is absent. */
function compareSpecificityFirst(a: BudgetRuleRow, b: BudgetRuleRow): number {
  if (b.priority !== a.priority) return b.priority - a.priority;
  const aAmount = a.amountMin != null || a.amountMax != null;
  const bAmount = b.amountMin != null || b.amountMax != null;
  if (aAmount !== bAmount) return aAmount ? -1 : 1;
  const aLen = normalizeRulePattern(a.payeeContains).length;
  const bLen = normalizeRulePattern(b.payeeContains).length;
  if (aLen !== bLen) return bLen - aLen;
  const created =
    new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  if (created !== 0) return created;
  return a.id.localeCompare(b.id);
}

function matchWith(
  rules: readonly BudgetRuleRow[],
  row: FixtureTx,
  compare: ((a: BudgetRuleRow, b: BudgetRuleRow) => number) | "today",
): BudgetRuleRow | null {
  if (compare === "today") {
    return findMatchingBudgetRule([...rules], {
      payee: row.payee,
      amount: row.amount,
      flow: row.flow,
    });
  }
  const sorted = [...rules].sort(compare);
  for (const candidate of sorted) {
    const winner = findMatchingBudgetRule([candidate], {
      payee: row.payee,
      amount: row.amount,
      flow: row.flow,
    });
    if (winner) return winner;
  }
  return null;
}

function inWindow(row: FixtureTx): boolean {
  return (
    row.date.slice(0, 10) >= WINDOW_START && row.date.slice(0, 10) <= TODAY
  );
}

function scored(rows: readonly FixtureTx[]): FixtureTx[] {
  return rows.filter((row) => inWindow(row) && row.splitRole !== "identity");
}

function categoryAfter(
  rules: readonly BudgetRuleRow[],
  row: FixtureTx,
  compare: ((a: BudgetRuleRow, b: BudgetRuleRow) => number) | "today",
): string {
  const winner = matchWith(rules, row, compare);
  return winner ? winner.category : row.category;
}

type HouseholdMetrics = {
  id: string;
  scoredBookings: number;
  ruleAssisted: number;
  categorizedWithoutAgreeingRule: number;
  autoCount: number;
  autoPct: number | null;
  exactDuplicateGroups: number;
  exactExtraRules: number;
  wrongAfterTodayReapply: number;
  wrongAfterSpecificityReapply: number;
  clicksToFixToday: number;
  clicksToFixAfterSpecificity: number;
};

function metrics(household: Household): HouseholdMetrics {
  const rows = scored(household.txs);
  let ruleAssisted = 0;
  let categorizedWithoutAgreeingRule = 0;
  let wrongToday = 0;
  let wrongNext = 0;
  for (const row of rows) {
    const winner = matchWith(household.rules, row, "today");
    const agrees = Boolean(
      winner && winner.category === row.category && winner.flow === row.flow,
    );
    if (agrees) ruleAssisted += 1;
    else if (row.category !== UNCATEGORIZED) {
      categorizedWithoutAgreeingRule += 1;
    }
    if (categoryAfter(household.rules, row, "today") !== row.truth) {
      wrongToday += 1;
    }
    if (
      categoryAfter(household.rules, row, compareSpecificityFirst) !== row.truth
    ) {
      wrongNext += 1;
    }
  }
  const groups = groupExactDuplicateBudgetRules(household.rules);
  const exactExtraRules = groups.reduce(
    (sum, group) => sum + Math.max(0, group.length - 1),
    0,
  );
  const autoCount = ruleAssisted + categorizedWithoutAgreeingRule;
  const total = rows.length;
  return {
    id: household.id,
    scoredBookings: total,
    ruleAssisted,
    categorizedWithoutAgreeingRule,
    autoCount,
    autoPct: total > 0 ? Math.round((autoCount / total) * 100) : null,
    exactDuplicateGroups: groups.length,
    exactExtraRules,
    wrongAfterTodayReapply: wrongToday,
    wrongAfterSpecificityReapply: wrongNext,
    clicksToFixToday: exactExtraRules + wrongToday,
    clicksToFixAfterSpecificity: exactExtraRules + wrongNext,
  };
}

const simple: Household = {
  id: "simple",
  rules: [
    rule({
      id: "rewe",
      payeeContains: "rewe",
      category: "Groceries",
      createdAt: "2025-01-15T00:00:00.000Z",
      source: "user",
    }),
  ],
  txs: [
    ...[
      "2026-07-15",
      "2026-07-28",
      "2026-08-04",
      "2026-08-19",
      "2026-09-02",
      "2026-09-16",
      "2026-09-30",
      "2026-10-03",
      "2026-08-11",
      "2026-09-08",
      "2026-07-21",
      "2026-10-09",
    ].map((date, index) =>
      tx({
        id: `rewe-${index}`,
        date,
        payee: "REWE Markt",
        amount: 18 + index,
        flow: "expense",
        category: "Groceries",
        truth: "Groceries",
      }),
    ),
    tx({
      id: "cafe-1",
      date: "2026-08-12",
      payee: "Cafe Nord",
      amount: 4.5,
      flow: "expense",
      category: UNCATEGORIZED,
      truth: UNCATEGORIZED,
    }),
    tx({
      id: "cafe-2",
      date: "2026-09-12",
      payee: "Cafe Nord",
      amount: 3.8,
      flow: "expense",
      category: UNCATEGORIZED,
      truth: UNCATEGORIZED,
    }),
    tx({
      id: "split-identity",
      date: "2026-08-20",
      payee: "REWE Markt",
      amount: 40,
      flow: "expense",
      category: "Groceries",
      truth: "Groceries",
      splitRole: "identity",
    }),
  ],
};

const messy: Household = {
  id: "messy",
  rules: [
    rule({
      id: "rewe-broad",
      payeeContains: "rewe",
      category: "Groceries",
      createdAt: "2026-08-01T00:00:00.000Z",
    }),
    rule({
      id: "rewe-to-go",
      payeeContains: "rewe to go",
      category: "Restaurants",
      createdAt: "2026-01-01T00:00:00.000Z",
    }),
    rule({
      id: "spotify-old",
      payeeContains: "spotify",
      category: "Subscriptions",
      createdAt: "2026-01-01T00:00:00.000Z",
    }),
    rule({
      id: "spotify-new",
      payeeContains: "spotify",
      category: "Subscriptions",
      createdAt: "2026-02-01T00:00:00.000Z",
    }),
    rule({
      id: "shell-band",
      payeeContains: "shell",
      category: "Transport",
      amountMin: 40,
      amountMax: 80,
      createdAt: "2025-06-01T00:00:00.000Z",
    }),
    rule({
      id: "shell-any",
      payeeContains: "shell",
      category: "Fees",
      createdAt: "2026-09-01T00:00:00.000Z",
    }),
  ],
  txs: [
    ...[
      "2026-08-03",
      "2026-08-18",
      "2026-09-04",
      "2026-09-19",
      "2026-10-05",
      "2026-10-08",
    ].map((date, index) =>
      tx({
        id: `togo-${index}`,
        date,
        payee: "REWE TO GO Berlin",
        amount: 9 + index,
        flow: "expense",
        category: "Groceries",
        truth: "Restaurants",
      }),
    ),
    ...Array.from({ length: 4 }, (_, index) =>
      tx({
        id: `markt-${index}`,
        date: `2026-09-${String(4 + index).padStart(2, "0")}`,
        payee: "REWE Markt",
        amount: 22 + index,
        flow: "expense",
        category: "Groceries",
        truth: "Groceries",
      }),
    ),
    ...Array.from({ length: 2 }, (_, index) =>
      tx({
        id: `spotify-${index}`,
        date: `2026-0${8 + index}-14`,
        payee: "Spotify AB",
        amount: 10.99,
        flow: "expense",
        category: "Subscriptions",
        truth: "Subscriptions",
      }),
    ),
    ...Array.from({ length: 2 }, (_, index) =>
      tx({
        id: `shell-fuel-${index}`,
        date: `2026-09-${String(18 + index).padStart(2, "0")}`,
        payee: "SHELL Tankstelle",
        amount: 55,
        flow: "expense",
        category: "Fees",
        truth: "Transport",
      }),
    ),
    tx({
      id: "shell-small",
      date: "2026-10-02",
      payee: "SHELL Shop",
      amount: 10,
      flow: "expense",
      category: "Fees",
      truth: "Fees",
    }),
  ],
};

const transfersArt9: Household = {
  id: "transfers-art9",
  rules: [
    rule({
      id: "etoro-out",
      payeeContains: "etoro usd",
      category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      flow: "expense",
      priority: 200,
      createdAt: "2026-01-01T00:00:00.000Z",
      source: "starter",
    }),
    rule({
      id: "etoro-in",
      payeeContains: "etoro usd",
      category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      flow: "income",
      priority: 200,
      createdAt: "2026-01-01T00:00:00.000Z",
      source: "starter",
    }),
    rule({
      id: "apotheke",
      payeeContains: "apotheke",
      category: "Health & Medical",
      createdAt: "2026-02-01T00:00:00.000Z",
      source: "merken",
    }),
    rule({
      id: "bank-broad",
      payeeContains: "bank",
      category: "Fees",
      createdAt: "2026-09-01T00:00:00.000Z",
    }),
    rule({
      id: "musterbank",
      payeeContains: "musterbank",
      category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      createdAt: "2026-01-01T00:00:00.000Z",
    }),
  ],
  txs: [
    ...["2026-08-11", "2026-08-25", "2026-09-11", "2026-10-02"].map(
      (date, index) =>
        tx({
          id: `etoro-out-${index}`,
          date,
          payee: "eToro USD",
          amount: 100 + index,
          flow: "expense",
          category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          truth: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        }),
    ),
    ...["2026-08-12", "2026-08-26", "2026-09-12", "2026-10-03"].map(
      (date, index) =>
        tx({
          id: `etoro-in-${index}`,
          date,
          payee: "eToro USD",
          amount: 100 + index,
          flow: "income",
          category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          truth: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        }),
    ),
    ...Array.from({ length: 5 }, (_, index) =>
      tx({
        id: `apo-${index}`,
        date: `2026-08-${String(10 + index).padStart(2, "0")}`,
        payee: "Apotheke am Markt",
        amount: 12 + index,
        flow: "expense",
        category: "Health & Medical",
        truth: "Health & Medical",
      }),
    ),
    ...Array.from({ length: 3 }, (_, index) =>
      tx({
        id: `muster-${index}`,
        date: `2026-09-${String(20 + index).padStart(2, "0")}`,
        payee: "MUSTERBANK EG Umbuchung",
        amount: 200,
        flow: "expense",
        category: "Fees",
        truth: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      }),
    ),
    ...Array.from({ length: 2 }, (_, index) =>
      tx({
        id: `other-${index}`,
        date: `2026-10-0${index + 1}`,
        payee: "Kiosk Sued",
        amount: 2,
        flow: "expense",
        category: UNCATEGORIZED,
        truth: UNCATEGORIZED,
      }),
    ),
  ],
};

const art9Cluster = {
  id: "expense::apotheke",
  corePayee: "apotheke am markt",
  suggestedNeedle: "apotheke",
  flow: "expense",
  count: 5,
  totalAmount: 70,
  dominantCategory: "Health & Medical",
  categoryConsistency: 1,
  alreadyCovered: false,
  distinctDateCount: 5,
  exampleTransactions: [{ payee: "Apotheke am Markt", amount: 12 }],
} as BudgetRuleSuggestCluster;

describe("smart rules P1 baseline (today's matcher)", () => {
  const households = [simple, messy, transfersArt9];
  const measured = households.map(metrics);

  it("prints today's baseline and the specificity-first projection", () => {
    const payload = {
      asOf: TODAY,
      windowStart: WINDOW_START,
      tree: "779adb472",
      households: measured,
    };
    console.log(`SMART_RULES_P1_BASELINE ${JSON.stringify(payload)}`);
    expect(measured.map((row) => row.id)).toEqual([
      "simple",
      "messy",
      "transfers-art9",
    ]);
  });

  it("locks the simple household", () => {
    const row = measured[0];
    expect(row).toMatchObject({
      scoredBookings: 14,
      ruleAssisted: 12,
      categorizedWithoutAgreeingRule: 0,
      autoCount: 12,
      autoPct: 86,
      exactDuplicateGroups: 0,
      exactExtraRules: 0,
      wrongAfterTodayReapply: 0,
      wrongAfterSpecificityReapply: 0,
      clicksToFixToday: 0,
      clicksToFixAfterSpecificity: 0,
    });
  });

  it("locks the messy household: the longer older needle wins", () => {
    const row = measured[1];
    expect(row).toMatchObject({
      scoredBookings: 15,
      ruleAssisted: 7,
      categorizedWithoutAgreeingRule: 8,
      autoCount: 15,
      autoPct: 100,
      exactDuplicateGroups: 1,
      exactExtraRules: 1,
      wrongAfterTodayReapply: 0,
      wrongAfterSpecificityReapply: 0,
      clicksToFixToday: 1,
      clicksToFixAfterSpecificity: 1,
    });
    expect(row?.autoPct).toBe(Math.round(((row?.autoCount ?? 0) / 15) * 100));
  });

  it("locks transfers and Art. 9: cross-flow twins are not exact duplicates", () => {
    const row = measured[2];
    expect(row).toMatchObject({
      scoredBookings: 18,
      ruleAssisted: 13,
      categorizedWithoutAgreeingRule: 3,
      autoCount: 16,
      autoPct: 89,
      exactDuplicateGroups: 0,
      exactExtraRules: 0,
      wrongAfterTodayReapply: 0,
      wrongAfterSpecificityReapply: 0,
      clicksToFixToday: 0,
      clicksToFixAfterSpecificity: 0,
    });
    expect(art9RuleSuggestClusterHitsMatcher(art9Cluster)).toBe(true);
    expect(
      filterExistingRulesForXaiOutbound(transfersArt9.rules).map(
        (item) => item.id,
      ),
    ).not.toContain("apotheke");
    expect(
      filterExistingRulesForXaiOutbound(transfersArt9.rules).some(
        (item) => item.category === "Health & Medical",
      ),
    ).toBe(false);
  });

  it("locks the 90-day proxy at 86, 100, and 89", () => {
    expect(budgetRulesZustandWindowStart(TODAY)).toBe(WINDOW_START);
    const expected = [86, 100, 89];
    households.forEach((household, index) => {
      const score = scoreBudgetRulesZustand({
        rules: household.rules,
        today: TODAY,
        bookings: household.txs.map((row) => ({
          date: row.date,
          payee: row.payee,
          amount: row.amount,
          flow: row.flow,
          category: row.category,
          splitRole: row.splitRole,
        })),
      });
      expect(score.pct).toBe(expected[index]);
      expect(score.scored).toBe(measured[index]?.scoredBookings);
      expect(score.ruleAgrees).toBe(measured[index]?.ruleAssisted);
      expect(score.categorizedWithout).toBe(
        measured[index]?.categorizedWithoutAgreeingRule,
      );
    });
  });
});
