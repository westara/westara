import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { groupExactDuplicateBudgetRules } from "@/lib/captain/budget/budget-rule-conflicts-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import {
  dismissRuleSuggestion,
  isRuleSuggestionDismissed,
} from "@/lib/captain/budget/budget-rules-suggest-dismiss-shared";
import type { BudgetRuleSuggestion } from "@/lib/captain/budget/budget-rules-suggest-engine-shared";
import {
  budgetRulesZustandWindowStart,
  exactDuplicateRuleIds,
  isBudgetRuleUnused,
  scoreBudgetRulesZustand,
  scoreZustandForOwner,
  suggestionCanTakeOver,
  suggestionOverlap,
  suggestionShowsAiChip,
  zustandListRuleIds,
  zustandSuggestionCards,
  zustandSuggestionsEnabled,
} from "@/lib/captain/budget/budget-rules-zustand-shared";

const TODAY = "2026-10-11";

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

function suggestion(
  partial: Partial<BudgetRuleSuggestion> &
    Pick<BudgetRuleSuggestion, "payeeContains" | "category">,
): BudgetRuleSuggestion {
  return {
    action: partial.action ?? "create",
    payeeContains: partial.payeeContains,
    category: partial.category,
    flow: partial.flow ?? "expense",
    rationale: "",
    matchPreviewCount: partial.matchPreviewCount ?? 2,
    confidence: "high",
    clusterId: partial.clusterId ?? partial.payeeContains,
    origin: partial.origin,
  };
}

describe("budget rules zustand window", () => {
  it("starts 90 days before today, inclusive", () => {
    expect(budgetRulesZustandWindowStart(TODAY)).toBe("2026-07-13");
  });

  it("drops identity rows and treats only Other as uncategorised", () => {
    const score = scoreBudgetRulesZustand({
      today: TODAY,
      rules: [
        rule({ id: "rewe", payeeContains: "rewe", category: "Groceries" }),
      ],
      bookings: [
        {
          date: "2026-08-01",
          payee: "REWE Markt",
          amount: 10,
          flow: "expense",
          category: "Groceries",
        },
        {
          date: "2026-08-02",
          payee: "Cafe",
          amount: 4,
          flow: "expense",
          category: "Other",
        },
        {
          date: "2026-08-03",
          payee: "Kiosk",
          amount: 3,
          flow: "expense",
          category: "Uncategorized",
        },
        {
          date: "2026-08-04",
          payee: "REWE Markt",
          amount: 40,
          flow: "expense",
          category: "Groceries",
          splitRole: "identity",
        },
        {
          date: "2026-01-01",
          payee: "REWE Markt",
          amount: 9,
          flow: "expense",
          category: "Groceries",
        },
      ],
    });
    expect(score).toMatchObject({
      scored: 3,
      ruleAgrees: 1,
      categorizedWithout: 1,
      autoCount: 2,
      pct: 67,
    });
  });

  it("returns no percent when the window is empty", () => {
    expect(
      scoreBudgetRulesZustand({ today: TODAY, rules: [], bookings: [] }).pct,
    ).toBeNull();
  });
});

describe("unused rules", () => {
  const now = new Date("2026-10-11T00:00:00.000Z");

  it("keeps an 11-month-old rule with a null stamp", () => {
    expect(
      isBudgetRuleUnused(
        {
          createdAt: "2025-11-11T00:00:00.000Z",
          lastAppliedAt: null,
        },
        now,
      ),
    ).toBe(false);
  });

  it("marks a 13-month-old rule with a null stamp", () => {
    expect(
      isBudgetRuleUnused(
        {
          createdAt: "2025-09-01T00:00:00.000Z",
          lastAppliedAt: null,
        },
        now,
      ),
    ).toBe(true);
  });

  it("keeps a 13-month-old rule applied last month", () => {
    expect(
      isBudgetRuleUnused(
        {
          createdAt: "2025-09-01T00:00:00.000Z",
          lastAppliedAt: "2026-09-11T00:00:00.000Z",
        },
        now,
      ),
    ).toBe(false);
  });
});

describe("zustand chips and cards", () => {
  const rewe = rule({ id: "a", payeeContains: "rewe", category: "Groceries" });
  const twin = rule({
    id: "b",
    payeeContains: "rewe",
    category: "Groceries",
    createdAt: "2026-02-01T00:00:00.000Z",
  });

  it("counts duplicate groups and filters the list to those rules", () => {
    expect(exactDuplicateRuleIds([rewe, twin]).sort()).toEqual(["a", "b"]);
    const ids = zustandListRuleIds("duplicates", ["a", "b"], []);
    expect(ids?.has("a")).toBe(true);
    expect(zustandListRuleIds("suggestions", ["a"], ["b"])).toBeNull();
    const audit = { attentionRuleIds: ["x"], noMatchRuleIds: ["y", "z"] };
    expect([...(zustandListRuleIds("attention", [], [], audit) ?? [])]).toEqual(
      ["x"],
    );
    expect(zustandListRuleIds("noMatches", [], [], audit)?.size).toBe(2);
    expect(zustandListRuleIds("attention", [], [])?.size).toBe(0);
  });

  it("hides Übernehmen on an exact overlap and keeps three card ids", () => {
    const row = suggestion({ payeeContains: "rewe", category: "Groceries" });
    expect(suggestionCanTakeOver(row, [rewe])).toBe(false);
    const overlap = suggestionOverlap(row, [rewe, twin]);
    expect(overlap?.total).toBe(2);
    expect(overlap?.ids).toEqual(["a", "b"]);
    expect(suggestionCanTakeOver(row, [])).toBe(true);
    expect(suggestionCanTakeOver({ ...row, action: "update" }, [])).toBe(false);
  });

  it("shows the AI attribute only when the row came from the model", () => {
    expect(suggestionShowsAiChip("grok")).toBe(true);
    expect(suggestionShowsAiChip(undefined)).toBe(false);
    expect(
      suggestionShowsAiChip(
        suggestion({
          payeeContains: "apotheke",
          category: "Health & Medical",
        }).origin,
      ),
    ).toBe(false);
  });

  it("caps cards at three until the suggestions chip is on", () => {
    const rows = [1, 2, 3, 4];
    expect(zustandSuggestionCards(rows, false)).toEqual([1, 2, 3]);
    expect(zustandSuggestionCards(rows, true)).toEqual(rows);
  });

  it("hides a card after Nein for that owner", () => {
    const storage = new Map<string, string>();
    const memory = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
    };
    const now = new Date("2026-10-11T00:00:00.000Z");
    dismissRuleSuggestion(memory, "owner-a", "rewe", "expense", now);
    expect(
      isRuleSuggestionDismissed(memory, "owner-a", "rewe", "expense", now),
    ).toBe(true);
    expect(
      isRuleSuggestionDismissed(memory, "owner-b", "rewe", "expense", now),
    ).toBe(false);
  });

  it("does not load suggestions for a multi-member set", () => {
    expect(zustandSuggestionsEnabled(["actor", "other"], "actor")).toBe(false);
    expect(zustandSuggestionsEnabled(["actor"], "actor")).toBe(true);
  });
});

describe("two members on All", () => {
  const today = TODAY;
  const aRule = rule({
    id: "a-rewe",
    payeeContains: "rewe",
    category: "Groceries",
  });
  const bRule = rule({
    id: "b-rewe",
    payeeContains: "rewe",
    category: "Groceries",
  });
  const bBooking = {
    date: "2026-08-01",
    payee: "B ONLY SHOP",
    amount: 8,
    flow: "expense" as const,
    category: "Groceries",
  };

  it("does not pool rules, bookings, or suggestion payees", () => {
    const pooled = scoreBudgetRulesZustand({
      today,
      rules: [aRule],
      bookings: [bBooking],
    });
    expect(pooled.ruleAgrees).toBe(0);

    const agreeingBooking = {
      ...bBooking,
      payee: "REWE Markt",
    };
    expect(
      scoreBudgetRulesZustand({
        today,
        rules: [aRule],
        bookings: [agreeingBooking],
      }).ruleAgrees,
    ).toBe(1);

    const scoped = scoreZustandForOwner({
      ownerId: "actor",
      allowedOwnerIds: ["actor", "member"],
      rulesByOwner: { actor: [aRule], member: [bRule] },
      bookingsByOwner: {
        actor: [],
        member: [agreeingBooking],
      },
      today,
      suggestions: [
        { ownerId: "actor", payeeContains: "rewe" },
        { ownerId: "member", payeeContains: "B ONLY SHOP" },
      ],
    });
    expect(groupExactDuplicateBudgetRules([aRule, bRule])).toHaveLength(1);
    expect(scoped.duplicateGroupCount).toBe(0);
    expect(scoped.ruleAgrees).toBe(0);
    expect(scoped.scored).toBe(0);
    expect(scoped.suggestions.map((row) => row.payeeContains)).toEqual([
      "rewe",
    ]);
  });

  it("returns an empty score when the owner is outside the scope", () => {
    const result = scoreZustandForOwner({
      ownerId: "member",
      allowedOwnerIds: ["actor"],
      rulesByOwner: { member: [bRule] },
      bookingsByOwner: { member: [bBooking] },
      today,
      suggestions: [{ ownerId: "member", payeeContains: "B ONLY SHOP" }],
    });
    expect(result.pct).toBeNull();
    expect(result.scored).toBe(0);
    expect(result.duplicateGroupCount).toBe(0);
    expect(result.suggestions).toEqual([]);
  });
});

describe("zustand copy", () => {
  const root = path.resolve(__dirname, "../../..");

  it("keeps suggestion copy and does not render a second category percent", () => {
    const de = readFileSync(
      path.join(
        root,
        "lib/i18n/namespace-snippets/budget-fleet-logbook-de.json",
      ),
      "utf8",
    );
    const en = readFileSync(
      path.join(
        root,
        "lib/i18n/namespace-snippets/budget-fleet-logbook-en.json",
      ),
      "utf8",
    );
    expect(de).toContain("Alle {n} Vorschläge");
    expect(en).toContain("All {n} suggestions");
    expect(de).toContain('"evidenceCount": "{count} Buchungen"');
    expect(en).toContain('"evidenceCount": "{count} bookings"');
    const panel = readFileSync(
      path.join(
        root,
        "components/captain/budget/budget-rules-zustand-panel.tsx",
      ),
      "utf8",
    );
    expect(panel).not.toContain("headline");
    expect(panel).not.toContain("lineScored");
    expect(panel).not.toContain("lineWithout");
    // Row meta says the consequence and the evidence in one grey line.
    expect(panel).toContain(
      'review.raw(row.matchPreviewCount === 1 ? "ruleMetaOne" : "ruleMeta")',
    );
    expect(panel).not.toContain('t.raw("evidence")');
    expect(panel).not.toContain('variant="gold"');
    expect(panel).not.toContain("w-full");
  });
});
