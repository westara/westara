import { describe, expect, it } from "vitest";

import { normalizeRulePattern } from "@/lib/captain/budget/budget-rule-conflicts-shared";
import {
  amountMatchesRule,
  applyBudgetRuleDisplayPayee,
  applyBudgetRulesToCategory,
  applyBudgetRuleToImportRow,
  type BudgetRuleMatchInput,
  type BudgetRuleRow,
  type BudgetRuleTestTransaction,
  budgetRuleAmountBounds,
  budgetRuleAmountModeFromBounds,
  budgetRuleApplyDateRange,
  budgetRuleDisplayPayeePreview,
  budgetRuleMatchPayee,
  budgetRulesPageHref,
  compareBudgetRulesByRecency,
  compareBudgetRulesBySpecificity,
  duplicateBudgetRuleMessage,
  filterTransactionsByApplyDateRange,
  findDuplicateBudgetRules,
  findMatchingBudgetRule,
  findMatchingBudgetRuleInOrder,
  findTransactionsMatchingRule,
  normalizePayeeNeedle,
  payeeContainsFromDescription,
  payeeContainsSuggestions,
  payeeInvoiceStyleNeedle,
  payeeMatchesAnyRuleNeedle,
  payeeMatchesRule,
  prepareBudgetRuleMatchInput,
  prioritiesForReorder,
  resolveBudgetMerkenCoverage,
  ruleMatchesPreparedInput,
  ruleMatchesTransaction,
  shortPayeeDisplayLabel,
  sortBudgetRulesByLastApplied,
  sortBudgetRulesByPriority,
} from "@/lib/captain/budget/budget-rules-shared";

function rule(
  partial: Partial<BudgetRuleRow> &
    Pick<BudgetRuleRow, "payeeContains" | "category">,
): BudgetRuleRow {
  return {
    id: partial.id ?? "rule-1",
    payeeContains: partial.payeeContains,
    amountMin: partial.amountMin ?? null,
    amountMax: partial.amountMax ?? null,
    category: partial.category,
    displayPayee: partial.displayPayee ?? null,
    flow: partial.flow ?? "expense",
    priority: partial.priority ?? 100,
    lastAppliedAt: partial.lastAppliedAt ?? null,
    createdAt: partial.createdAt ?? "2026-01-01T00:00:00.000Z",
  };
}

describe("budget rules matching", () => {
  it("matches payee substring case-insensitively", () => {
    expect(payeeMatchesRule("REWE Markt München", "rewe")).toBe(true);
    expect(payeeMatchesRule("Netflix.com", "spotify")).toBe(false);
  });

  it("matches European letters without requiring the same diacritics", () => {
    expect(payeeMatchesRule("Café Müller", "cafe")).toBe(true);
    expect(payeeMatchesRule("Café Müller", "müller")).toBe(true);
    expect(payeeMatchesRule("Piekarnia Łódź", "lodz")).toBe(true);
  });

  it("keeps spaces in the needle as a contiguous phrase", () => {
    const stored =
      "Stadtwerke Verkehrsgesellschaft\nAbo 123456-2-082026-1 V-123456-2";
    expect(payeeMatchesRule(stored, "abo 123456")).toBe(true);
    expect(payeeMatchesRule("Abo 123456-2-082026-1", "abo 123456")).toBe(true);
    expect(payeeMatchesRule("Abo 999999 monthly", "abo 123456")).toBe(false);
    expect(payeeMatchesRule("abo something else", "abo 123456")).toBe(false);
  });

  it("collapses extra spaces and newlines before matching", () => {
    expect(normalizePayeeNeedle("  Abo   123456  ")).toBe("abo 123456");
    expect(payeeMatchesRule("Abo 123456-2-082026", "abo  123456")).toBe(true);
    expect(payeeMatchesRule("Abo\n123456-2-082026", "abo 123456")).toBe(true);
    expect(
      payeeMatchesRule(
        "Stadtwerke Verkehrsgesellschaft\nAbo 123456-2",
        "abo  123456",
      ),
    ).toBe(true);
  });

  it("respects optional amount bounds", () => {
    expect(amountMatchesRule(49.9, 40, 60)).toBe(true);
    expect(amountMatchesRule(10, 40, 60)).toBe(false);
    expect(amountMatchesRule(10, null, null)).toBe(true);
  });

  it("picks highest priority rule", () => {
    const rules = [
      rule({
        id: "low",
        payeeContains: "rewe",
        category: "Groceries",
        priority: 50,
      }),
      rule({
        id: "high",
        payeeContains: "rewe",
        category: "Restaurants",
        priority: 200,
      }),
    ];
    const match = findMatchingBudgetRule(rules, {
      payee: "REWE Süd",
      amount: 42,
      flow: "expense",
    });
    expect(match?.id).toBe("high");
    expect(match?.category).toBe("Restaurants");
  });

  it("prefers an amount band, then a longer needle, then the older rule", () => {
    const band = findMatchingBudgetRule(
      [
        rule({
          id: "open",
          payeeContains: "shell",
          category: "Fees",
          createdAt: "2026-09-01T00:00:00.000Z",
        }),
        rule({
          id: "bounded",
          payeeContains: "shell",
          category: "Transport",
          amountMin: 40,
          amountMax: 80,
          createdAt: "2025-06-01T00:00:00.000Z",
        }),
      ],
      { payee: "SHELL Tankstelle", amount: 55, flow: "expense" },
    );
    expect(band?.id).toBe("bounded");

    const longer = findMatchingBudgetRule(
      [
        rule({
          id: "broad",
          payeeContains: "rewe",
          category: "Groceries",
          createdAt: "2026-08-01T00:00:00.000Z",
        }),
        rule({
          id: "specific",
          payeeContains: "rewe to go",
          category: "Restaurants",
          createdAt: "2026-01-01T00:00:00.000Z",
        }),
      ],
      { payee: "REWE TO GO Berlin", amount: 9, flow: "expense" },
    );
    expect(longer?.id).toBe("specific");

    const older = findMatchingBudgetRule(
      [
        rule({
          id: "newer",
          payeeContains: "spotify",
          category: "Fees",
          createdAt: "2026-02-01T00:00:00.000Z",
        }),
        rule({
          id: "older",
          payeeContains: "spotify",
          category: "Subscriptions",
          createdAt: "2026-01-01T00:00:00.000Z",
        }),
      ],
      { payee: "Spotify AB", amount: 10.99, flow: "expense" },
    );
    expect(older?.id).toBe("older");

    const tie = findMatchingBudgetRule(
      [
        rule({
          id: "b",
          payeeContains: "aldi",
          category: "Groceries",
          createdAt: "2026-01-01T00:00:00.000Z",
        }),
        rule({
          id: "a",
          payeeContains: "aldi",
          category: "Groceries",
          createdAt: "2026-01-01T00:00:00.000Z",
        }),
      ],
      { payee: "ALDI", amount: 12, flow: "expense" },
    );
    expect(tie?.id).toBe("a");
  });

  it("prefers the longer raw needle when a legal form ties the normalised pattern", () => {
    const rules = [
      rule({
        id: "broad",
        payeeContains: "rewe",
        category: "Groceries",
        createdAt: "2020-01-01T00:00:00.000Z",
      }),
      rule({
        id: "narrow",
        payeeContains: "rewe gmbh",
        category: "Restaurants",
        createdAt: "2026-06-01T00:00:00.000Z",
      }),
    ];
    const legalForm = findMatchingBudgetRule(rules, {
      payee: "REWE GmbH Berlin",
      amount: 42,
      flow: "expense",
    });
    expect(legalForm?.id).toBe("narrow");
    expect(legalForm?.category).toBe("Restaurants");

    const broadOnly = findMatchingBudgetRule(rules, {
      payee: "REWE Markt",
      amount: 42,
      flow: "expense",
    });
    expect(broadOnly?.id).toBe("broad");
  });

  it("lets a bounded rule at priority 200 beat an open rule, and the older open rule win when neither has a band", () => {
    const bounded = findMatchingBudgetRule(
      [
        rule({
          id: "open-transfer",
          payeeContains: "shell",
          category: "Account transfer",
          priority: 200,
          createdAt: "2026-01-01T00:00:00.000Z",
        }),
        rule({
          id: "bounded-spend",
          payeeContains: "shell",
          category: "Transport",
          priority: 200,
          amountMin: 40,
          amountMax: 80,
          createdAt: "2026-06-01T00:00:00.000Z",
        }),
      ],
      { payee: "SHELL", amount: 55, flow: "expense" },
    );
    expect(bounded?.id).toBe("bounded-spend");

    const olderOpen = findMatchingBudgetRule(
      [
        rule({
          id: "newer-open",
          payeeContains: "shell",
          category: "Fees",
          priority: 200,
          createdAt: "2026-08-01T00:00:00.000Z",
        }),
        rule({
          id: "older-open",
          payeeContains: "shell",
          category: "Transport",
          priority: 200,
          createdAt: "2026-01-01T00:00:00.000Z",
        }),
      ],
      { payee: "SHELL", amount: 55, flow: "expense" },
    );
    expect(olderOpen?.id).toBe("older-open");

    const dragged = findMatchingBudgetRule(
      [
        rule({
          id: "long-old",
          payeeContains: "rewe to go",
          category: "Restaurants",
          priority: 100,
          createdAt: "2024-01-01T00:00:00.000Z",
        }),
        rule({
          id: "dragged",
          payeeContains: "rewe",
          category: "Groceries",
          priority: 210,
          createdAt: "2026-09-01T00:00:00.000Z",
        }),
      ],
      { payee: "REWE TO GO", amount: 8, flow: "expense" },
    );
    expect(dragged?.id).toBe("dragged");
  });

  it("detects duplicate payee patterns", () => {
    const rules = [rule({ payeeContains: "rewe", category: "Groceries" })];
    const duplicates = findDuplicateBudgetRules(rules, {
      payeeContains: "rewe markt",
      category: "Groceries",
      flow: "expense",
      amountMin: null,
      amountMax: null,
    });
    expect(duplicates).toHaveLength(1);
    expect(duplicateBudgetRuleMessage(duplicates)).toContain("similar rule");
  });

  it("merken coverage: covering agrees hides a new rule", () => {
    const rules = [
      rule({ id: "kiosk", payeeContains: "kiosk", category: "Fees" }),
    ];
    const result = resolveBudgetMerkenCoverage({
      rules,
      payee: "Kiosk Cekin",
      amount: 5,
      flow: "expense",
      category: "Fees",
      candidatePattern: "kiosk cekin",
    });
    expect(result.covering?.id).toBe("kiosk");
    expect(result.coveringAgrees).toBe(true);
    expect(result.overlaps.map((row) => row.id)).toContain("kiosk");
    expect(result.exactMatch).toBeNull();
  });

  it("merken coverage: exact needle is an existing rule", () => {
    const rules = [
      rule({ id: "kiosk", payeeContains: "kiosk", category: "Fees" }),
      rule({
        id: "full",
        payeeContains: "kiosk cekin",
        category: "Fees",
      }),
    ];
    const result = resolveBudgetMerkenCoverage({
      rules,
      payee: "Kiosk Cekin",
      amount: 5,
      flow: "expense",
      category: "Fees",
      candidatePattern: "kiosk cekin",
    });
    expect(result.exactMatch?.id).toBe("full");
    expect(result.coveringAgrees).toBe(true);
  });

  it("merken coverage: covering disagrees when category differs", () => {
    const rules = [
      rule({ id: "kiosk", payeeContains: "kiosk", category: "Groceries" }),
    ];
    const result = resolveBudgetMerkenCoverage({
      rules,
      payee: "Kiosk Cekin",
      amount: 5,
      flow: "expense",
      category: "Fees",
      candidatePattern: "kiosk",
    });
    expect(result.coveringAgrees).toBe(false);
    expect(result.overlaps).toHaveLength(1);
  });

  it("merken coverage: empty when no rule matches", () => {
    const result = resolveBudgetMerkenCoverage({
      rules: [rule({ payeeContains: "rewe", category: "Groceries" })],
      payee: "Kiosk Cekin",
      amount: 5,
      flow: "expense",
      category: "Fees",
      candidatePattern: "kiosk",
    });
    expect(result.covering).toBeNull();
    expect(result.coveringAgrees).toBe(false);
    expect(result.overlaps).toHaveLength(0);
    expect(result.exactMatch).toBeNull();
    expect(result.exactMatchApplies).toBe(false);
  });

  it("merken coverage: missing amount still infers covering from payee and flow", () => {
    const rules = [
      rule({
        id: "kiosk",
        payeeContains: "kiosk",
        category: "Fees",
        amountMin: 1,
        amountMax: 10,
      }),
    ];
    const result = resolveBudgetMerkenCoverage({
      rules,
      payee: "Kiosk Cekin",
      amount: null,
      flow: "expense",
      category: "Fees",
      candidatePattern: "kiosk cekin",
    });
    expect(result.covering?.id).toBe("kiosk");
    expect(result.coveringAgrees).toBe(true);
  });

  it("merken coverage: exact needle does not apply when amount is out of bounds", () => {
    const rules = [
      rule({
        id: "netflix",
        payeeContains: "netflix",
        category: "Subscriptions",
        amountMin: 13.99,
        amountMax: 13.99,
      }),
    ];
    const result = resolveBudgetMerkenCoverage({
      rules,
      payee: "Netflix.com",
      amount: 50,
      flow: "expense",
      category: "Fees",
      candidatePattern: "netflix",
    });
    expect(result.exactMatch?.id).toBe("netflix");
    expect(result.exactMatchApplies).toBe(false);
    expect(result.covering).toBeNull();
  });

  it("merken coverage: exactMatch picks the higher-priority same needle", () => {
    const rules = [
      rule({
        id: "low",
        payeeContains: "rewe",
        category: "Groceries",
        priority: 50,
      }),
      rule({
        id: "high",
        payeeContains: "rewe",
        category: "Restaurants",
        priority: 200,
      }),
    ];
    const result = resolveBudgetMerkenCoverage({
      rules,
      payee: "REWE Süd",
      amount: 42,
      flow: "expense",
      category: "Groceries",
      candidatePattern: "rewe",
    });
    expect(result.exactMatch?.id).toBe("high");
    expect(result.exactMatchApplies).toBe(true);
    expect(result.coveringAgrees).toBe(false);
  });

  it("merken coverage: exactMatch can disagree with the current category", () => {
    const rules = [
      rule({ id: "kiosk", payeeContains: "kiosk", category: "Groceries" }),
    ];
    const result = resolveBudgetMerkenCoverage({
      rules,
      payee: "Kiosk Cekin",
      amount: 5,
      flow: "expense",
      category: "Fees",
      candidatePattern: "kiosk",
    });
    expect(result.exactMatch?.id).toBe("kiosk");
    expect(result.exactMatchApplies).toBe(true);
    expect(result.coveringAgrees).toBe(false);
  });

  it("builds an inclusive month or year apply range", () => {
    expect(budgetRuleApplyDateRange("month", 2026, 8)).toEqual({
      fromDate: "2026-08-01",
      toDate: "2026-08-31",
    });
    expect(budgetRuleApplyDateRange("year", 2026, 8)).toEqual({
      fromDate: "2026-01-01",
      toDate: "2026-12-31",
    });
    expect(budgetRuleApplyDateRange("month", 2024, 2).toDate).toBe(
      "2024-02-29",
    );
  });

  it("filters transactions by apply date range", () => {
    const rows = [
      { id: "jul", date: "2026-07-31" },
      { id: "aug", date: "2026-08-01" },
      { id: "sep", date: "2026-09-01T00:00:00.000Z" },
    ];
    expect(
      filterTransactionsByApplyDateRange(
        rows,
        budgetRuleApplyDateRange("month", 2026, 8),
      ).map((row) => row.id),
    ).toEqual(["aug"]);
    expect(
      filterTransactionsByApplyDateRange(
        rows,
        budgetRuleApplyDateRange("year", 2026, 8),
      ).map((row) => row.id),
    ).toEqual(["jul", "aug", "sep"]);
  });

  it("finds transactions for test preview", () => {
    const candidate = rule({
      payeeContains: "spotify",
      category: "Subscriptions",
    });
    const txs: BudgetRuleTestTransaction[] = [
      {
        id: "1",
        date: "2026-03-01",
        payee: "Spotify AB",
        amount: 9.99,
        flow: "expense",
        category: "Uncategorized",
      },
      {
        id: "2",
        date: "2026-03-02",
        payee: "REWE",
        amount: 40,
        flow: "expense",
        category: "Groceries",
      },
    ];
    const matches = findTransactionsMatchingRule(candidate, txs, 5);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.payee).toBe("Spotify AB");
  });

  it("keeps an old booking outside the rule's category inside the limit", () => {
    // The row counts all matches; the detail lists a capped few. An old
    // booking the rule has not applied to must still be in that list.
    const candidate = rule({ payeeContains: "rewe", category: "Groceries" });
    const sorted: BudgetRuleTestTransaction[] = Array.from(
      { length: 3 },
      (_, index) => ({
        id: `new-${index}`,
        date: `2026-12-0${index + 1}`,
        payee: "REWE SAGT DANKE",
        amount: 5,
        flow: "expense" as const,
        category: "Groceries",
      }),
    );
    const old: BudgetRuleTestTransaction = {
      id: "old",
      date: "2024-01-05",
      payee: "REWE Markt",
      amount: 12,
      flow: "expense",
      category: "Uncategorized",
    };
    const matches = findTransactionsMatchingRule(
      candidate,
      [...sorted, old],
      2,
    );
    expect(matches.map((tx) => tx.id)).toEqual(["old", "new-2"]);
  });

  it("assigns descending priorities on reorder", () => {
    const map = prioritiesForReorder(["a", "b", "c"]);
    expect(map.get("a")).toBe(30);
    expect(map.get("c")).toBe(10);
  });

  it("applies rule category to transaction rows", () => {
    const rules = [
      rule({ payeeContains: "spotify", category: "Subscriptions" }),
    ];
    const updated = applyBudgetRulesToCategory(rules, {
      payee: "Spotify AB",
      amount: 9.99,
      flow: "expense",
      category: "Uncategorized",
    });
    expect(updated.category).toBe("Subscriptions");
  });

  it("applies a saved rule to an imported row and renames the inbox title", () => {
    const rules = [
      rule({
        payeeContains: "paypal",
        category: "Groceries",
        displayPayee: "Rewe",
      }),
    ];
    const source = {
      payee: "PAYPAL *REWE SAGT DANKE\nKartenzahlung",
      bankPayee: null,
      amount: 12.4,
      flow: "expense" as const,
      category: "Uncategorized",
    };
    const applied = applyBudgetRuleToImportRow(rules, source);
    expect(applied.ruleId).toBe("rule-1");
    expect(applied.row).toEqual({
      ...source,
      category: "Groceries",
      flow: "expense",
      payee: "Rewe\nKartenzahlung",
      bankPayee: "PAYPAL *REWE SAGT DANKE\nKartenzahlung",
    });
  });

  it("matches an imported shop when the bank payee is only the card acquirer", () => {
    const rules = [
      rule({
        id: "golf",
        payeeContains: "golf",
        category: "Entertainment & Sport",
      }),
    ];
    const source = {
      payee: "Golfplatz Beispiel",
      bankPayee: "VISA Debitkartenumsatz",
      amount: 42,
      flow: "expense" as const,
      category: "Uncategorized",
    };
    const applied = applyBudgetRuleToImportRow(rules, source);
    expect(applied.ruleId).toBe("golf");
    expect(applied.row.category).toBe("Entertainment & Sport");
    expect(applied.row.payee).toBe("Golfplatz Beispiel");
    expect(applied.row.bankPayee).toBe("VISA Debitkartenumsatz");
  });

  it("leaves an imported row unchanged when no rule matches", () => {
    const source = {
      payee: "Baeckerei Beispiel",
      bankPayee: "Kartenzahlung",
      amount: 4.2,
      flow: "expense" as const,
      category: "Uncategorized",
    };
    const applied = applyBudgetRuleToImportRow(
      [rule({ payeeContains: "golf", category: "Entertainment & Sport" })],
      source,
    );
    expect(applied.ruleId).toBeNull();
    expect(applied.row).toBe(source);
  });

  it("matches renamed Actuals on frozen bank payee", () => {
    const rules = [
      rule({
        payeeContains: "paypal",
        category: "Groceries",
        displayPayee: "Rewe",
      }),
    ];
    expect(
      findMatchingBudgetRule(rules, {
        payee: "Rewe",
        bankPayee: "PAYPAL *REWE SAGT DANKE",
        amount: 12.4,
        flow: "expense",
      })?.id,
    ).toBe("rule-1");
  });

  it("matches a shop rule when bankPayee is only the card acquirer", () => {
    const rules = [
      rule({
        id: "golf",
        payeeContains: "golf",
        category: "Entertainment & Sport",
      }),
      rule({
        id: "cafe",
        payeeContains: "cafe",
        category: "Restaurants",
      }),
    ];
    expect(
      findMatchingBudgetRule(rules, {
        payee: "Golfplatz Beispiel",
        bankPayee: "VISA Debitkartenumsatz",
        amount: 42,
        flow: "expense",
      })?.id,
    ).toBe("golf");
    expect(
      findMatchingBudgetRule(rules, {
        payee: "Cafe Beispiel",
        bankPayee: "Payone GmbH",
        amount: 3.8,
        flow: "expense",
      })?.category,
    ).toBe("Restaurants");
    expect(
      findMatchingBudgetRule(rules, {
        payee: "Baeckerei Beispiel",
        bankPayee: "Kartenzahlung",
        amount: 4.2,
        flow: "expense",
      }),
    ).toBeNull();
  });

  it("extracts a stable payee token from descriptions", () => {
    expect(payeeContainsFromDescription("  REWE Markt  ")).toBe("rewe");
    expect(payeeContainsFromDescription("AB")).toBe("ab");
    expect(
      payeeContainsFromDescription(
        "REWE SAGT DANKE MREF: 123 EREF: 456 IBAN: DE00",
      ),
    ).toBe("rewe");
    expect(payeeContainsFromDescription("Amazon EU S.a.r.l. GmbH")).toBe(
      "amazon",
    );
    expect(
      payeeContainsFromDescription(
        "REWE SAGT DANKE. 40000001/Musterweg\nKartenzahlung",
      ),
    ).toBe("rewe");
  });

  it("prefers a stable Abo/id phrase over the first Empfänger token", () => {
    expect(payeeInvoiceStyleNeedle("Abo 123456-2-082026-1 V-123456-2")).toBe(
      "abo 123456",
    );
    expect(
      payeeContainsFromDescription("Abo 123456-2-082026-1 V-123456-2"),
    ).toBe("abo 123456");
    expect(
      payeeContainsFromDescription(
        "Stadtwerke Verkehrsgesellschaft mbH\nAbo 123456-2-082026-1 V-123456-2",
      ),
    ).toBe("abo 123456");
    expect(payeeContainsFromDescription("REWE Markt")).toBe("rewe");
    expect(
      payeeContainsFromDescription(
        "MUSTERBANK EG Musterstadt CRS/Musterstadt/DE 11.09.2026/12:00 girocard GA 37040044/00",
      ),
    ).toBe("girocard ga");
    expect(
      payeeContainsSuggestions("MUSTERBANK EG\nMUSTERBANK EG girocard GA 1"),
    ).toEqual(["girocard ga"]);
  });

  it("suggests editable payee patterns", () => {
    const suggestions = payeeContainsSuggestions("REWE Markt München GmbH");
    expect(suggestions[0]).toBe("rewe");
    expect(suggestions).toContain("rewe markt");

    const stadtwerke = payeeContainsSuggestions(
      "Stadtwerke Verkehrsgesellschaft mbH\nAbo 123456-2-082026-1 V-123456-2",
    );
    expect(stadtwerke[0]).toBe("abo 123456");
    expect(stadtwerke).toContain("stadtwerke");
  });

  it("matches a booking against any saved Regel needle", () => {
    const payee =
      "Stadtwerke Verkehrsgesellschaft mbH\nAbo 123456-2-082026-1 V-123456-2";
    expect(payeeMatchesAnyRuleNeedle(payee, ["abo 123456", "rewe"])).toBe(true);
    expect(payeeMatchesAnyRuleNeedle(payee, ["rewe", "netflix"])).toBe(false);
    expect(
      payeeMatchesAnyRuleNeedle("REWE Markt", new Set(["abo 123456", "rewe"])),
    ).toBe(true);
  });

  it("builds Autopilot deep links", () => {
    expect(budgetRulesPageHref()).toBe("/budget/rules");
    expect(budgetRulesPageHref("abc-1")).toBe(
      "/budget/rules?rule=abc-1&focus=1",
    );
    expect(budgetRulesPageHref("abc-1", { edit: true })).toBe(
      "/budget/rules?rule=abc-1&focus=1&edit=1",
    );
  });

  it("maps amount modes to bounds", () => {
    expect(budgetRuleAmountModeFromBounds(null, null)).toBe("any");
    expect(budgetRuleAmountModeFromBounds(9.99, 9.99)).toBe("exact");
    expect(budgetRuleAmountModeFromBounds(5, 20)).toBe("range");
    expect(budgetRuleAmountBounds("any")).toEqual({
      amountMin: null,
      amountMax: null,
    });
    expect(budgetRuleAmountBounds("exact", { exactAmount: 12.5 })).toEqual({
      amountMin: 12.5,
      amountMax: 12.5,
    });
  });

  it("shortens bank payee noise for calm analytics labels", () => {
    expect(
      shortPayeeDisplayLabel(
        "Rundfunk 07.2026 - 09.2026 Beitragsnr. 123456789 EREF: 123456789 MREF: 1234",
      ),
    ).toBe("Rundfunk 07.2026 - 09.2026");
    expect(
      shortPayeeDisplayLabel(
        "MUSTERVEREIN Mitgliedsbeitrag 3. Quartal 2026 Beispiel, Max Quartalsbeitrag 15E MREF: 1000005",
      ),
    ).toBe("MUSTERVEREIN");
    expect(
      shortPayeeDisplayLabel(
        "REWE SAGT DANKE. 40000001/Musterweg\nKartenzahlung",
      ),
    ).toBe("REWE SAGT DANKE");
  });

  it("sorts rules by last applied descending for Grok context", () => {
    const sorted = sortBudgetRulesByLastApplied([
      rule({
        id: "old",
        payeeContains: "rewe",
        category: "Groceries",
        priority: 200,
        lastAppliedAt: "2026-06-01T00:00:00.000Z",
      }),
      rule({
        id: "new",
        payeeContains: "netflix",
        category: "Subscriptions",
        priority: 50,
        lastAppliedAt: "2026-07-08T00:00:00.000Z",
      }),
    ]);
    expect(sorted[0]?.id).toBe("new");
  });
});

describe("budget rule display payee", () => {
  it("rewrites the title and freezes original bank text", () => {
    const first = applyBudgetRuleDisplayPayee(
      "PAYPAL *REWE SAGT DANKE\nKartenzahlung",
      null,
      "Rewe",
    );
    expect(first.payee).toBe("Rewe\nKartenzahlung");
    expect(first.bankPayee).toBe("PAYPAL *REWE SAGT DANKE\nKartenzahlung");

    const again = applyBudgetRuleDisplayPayee(
      first.payee,
      first.bankPayee,
      "Rewe",
    );
    expect(again.payee).toBe("Rewe\nKartenzahlung");
    expect(again.bankPayee).toBe(first.bankPayee);
  });

  it("retargets from frozen bank text when the label changes", () => {
    const next = applyBudgetRuleDisplayPayee(
      "Rewe\nKartenzahlung",
      "PAYPAL *REWE SAGT DANKE\nKartenzahlung",
      "Amazon",
    );
    expect(next.payee).toBe("Amazon\nKartenzahlung");
    expect(next.bankPayee).toBe("PAYPAL *REWE SAGT DANKE\nKartenzahlung");
  });

  it("leaves payee alone when Anzeige als is empty", () => {
    const result = applyBudgetRuleDisplayPayee("PAYPAL *REWE", null, "  ");
    expect(result.payee).toBe("PAYPAL *REWE");
    expect(result.bankPayee).toBeNull();
  });

  it("clips display labels and builds a before/after preview", () => {
    const preview = budgetRuleDisplayPayeePreview(
      "NETFLIX INTERNATIONAL B.V.",
      "  Netflix  ",
    );
    expect(preview).toEqual({
      before: "NETFLIX INTERNATIONAL B.V.",
      after: "Netflix",
    });
    const long = applyBudgetRuleDisplayPayee("Merchant", null, "A".repeat(80));
    expect(long.payee.length).toBe(40);
  });
});

/** The matcher before needles were cached: one normalisation per pair. */
function referenceRuleMatches(
  candidate: BudgetRuleRow,
  input: BudgetRuleMatchInput,
): boolean {
  if (candidate.flow !== input.flow) return false;
  if (!payeeMatchesRule(budgetRuleMatchPayee(input), candidate.payeeContains)) {
    return false;
  }
  return amountMatchesRule(
    input.amount,
    candidate.amountMin,
    candidate.amountMax,
  );
}

/** The D2 comparator before sort keys were cached. */
function referenceSpecificity(a: BudgetRuleRow, b: BudgetRuleRow): number {
  if (b.priority !== a.priority) return b.priority - a.priority;
  const aAmount = a.amountMin != null || a.amountMax != null;
  const bAmount = b.amountMin != null || b.amountMax != null;
  if (aAmount !== bAmount) return aAmount ? -1 : 1;
  const lengthGap =
    normalizeRulePattern(b.payeeContains).length -
    normalizeRulePattern(a.payeeContains).length;
  if (lengthGap !== 0) return lengthGap;
  const rawGap =
    normalizePayeeNeedle(b.payeeContains).length -
    normalizePayeeNeedle(a.payeeContains).length;
  if (rawGap !== 0) return rawGap;
  const created =
    new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  if (created !== 0) return created;
  return a.id.localeCompare(b.id);
}

function referenceRecency(a: BudgetRuleRow, b: BudgetRuleRow): number {
  return (
    b.priority - a.priority ||
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

describe("prepared rule matching", () => {
  const rules: BudgetRuleRow[] = [
    rule({ id: "r1", payeeContains: "rewe", category: "Groceries" }),
    rule({ id: "r2", payeeContains: "REWE GmbH", category: "Groceries" }),
    rule({
      id: "r3",
      payeeContains: "rewe frankfurt",
      category: "Dining",
      createdAt: "2025-03-01T00:00:00.000Z",
    }),
    rule({ id: "r4", payeeContains: "a", category: "Other" }),
    rule({
      id: "r5",
      payeeContains: "girocard ga",
      category: "Account transfer",
      priority: 200,
    }),
    rule({ id: "r6", payeeContains: "Bargeldauszahlung", category: "Fees" }),
    rule({ id: "r7", payeeContains: "Müller", category: "Drugstore" }),
    rule({
      id: "r8",
      payeeContains: "rewe",
      category: "Groceries",
      amountMin: 10,
      amountMax: 60,
    }),
    rule({
      id: "r9",
      payeeContains: "Arbeitgeber",
      category: "Salary",
      flow: "income",
    }),
    rule({
      id: "r10",
      payeeContains: "stadtwerke",
      category: "Utilities",
      createdAt: "not a date",
    }),
    rule({ id: "r11", payeeContains: "stadtwerke", category: "Housing" }),
  ];
  const inputs: BudgetRuleMatchInput[] = [
    { payee: "REWE Frankfurt Zeil", amount: 42, flow: "expense" },
    { payee: "Rewe   GmbH", amount: 120, flow: "expense" },
    {
      payee: "Lebensmittel",
      bankPayee: "REWE Markt 0815",
      amount: 12,
      flow: "expense",
    },
    { payee: "REWE", amount: 0, flow: "expense" },
    { payee: "REWE", amount: Number.NaN, flow: "expense" },
    { payee: "GIROCARD GA 12345 Sparkasse", amount: -50, flow: "expense" },
    { payee: "Bargeld Auszahlung Automat", amount: 100, flow: "expense" },
    { payee: "Drogerie MUELLER", amount: 9.5, flow: "expense" },
    { payee: "Drogerie Müller", amount: 9.5, flow: "expense" },
    { payee: "Arbeitgeber AG Gehalt", amount: 3200, flow: "income" },
    { payee: "Arbeitgeber AG Gehalt", amount: 3200, flow: "expense" },
    { payee: "Stadtwerke Köln", amount: 80, flow: "expense" },
    { payee: "", bankPayee: null, amount: 5, flow: "expense" },
  ];

  it("matches exactly like one normalisation per rule and booking", () => {
    for (const input of inputs) {
      const subject = prepareBudgetRuleMatchInput(input);
      for (const candidate of rules) {
        const expected = referenceRuleMatches(candidate, input);
        expect(ruleMatchesTransaction(candidate, input)).toBe(expected);
        expect(ruleMatchesPreparedInput(candidate, subject)).toBe(expected);
      }
    }
  });

  it("keeps the D2 and recency orders", () => {
    const shuffled = [...rules].reverse();
    expect(sortBudgetRulesByPriority(shuffled).map((r) => r.id)).toEqual(
      [...shuffled].sort(referenceSpecificity).map((r) => r.id),
    );
    expect(
      [...shuffled].sort(compareBudgetRulesBySpecificity).map((r) => r.id),
    ).toEqual([...shuffled].sort(referenceSpecificity).map((r) => r.id));
    expect(
      [...shuffled].sort(compareBudgetRulesByRecency).map((r) => r.id),
    ).toEqual([...shuffled].sort(referenceRecency).map((r) => r.id));
  });

  it("finds the same winner sorted once as sorted per booking", () => {
    const ordered = sortBudgetRulesByPriority(rules);
    for (const input of inputs) {
      const expected =
        [...rules]
          .sort(referenceSpecificity)
          .find((candidate) => referenceRuleMatches(candidate, input)) ?? null;
      expect(findMatchingBudgetRule(rules, input)?.id ?? null).toBe(
        expected?.id ?? null,
      );
      expect(
        findMatchingBudgetRuleInOrder(
          ordered,
          prepareBudgetRuleMatchInput(input),
        )?.id ?? null,
      ).toBe(expected?.id ?? null);
    }
  });

  it("re-reads a rule edited in place instead of a cached needle", () => {
    const edited = rule({ id: "e1", payeeContains: "rewe", category: "Food" });
    const lidl = { payee: "LIDL Berlin", amount: 20, flow: "expense" as const };
    expect(ruleMatchesTransaction(edited, lidl)).toBe(false);
    edited.payeeContains = "lidl";
    expect(ruleMatchesTransaction(edited, lidl)).toBe(true);

    const older = rule({
      id: "o1",
      payeeContains: "x1",
      category: "Food",
      createdAt: "2026-01-02T00:00:00.000Z",
    });
    const newer = rule({
      id: "o2",
      payeeContains: "x2",
      category: "Food",
      createdAt: "2026-01-03T00:00:00.000Z",
    });
    expect(sortBudgetRulesByPriority([newer, older]).map((r) => r.id)).toEqual([
      "o1",
      "o2",
    ]);
    older.createdAt = "2026-01-04T00:00:00.000Z";
    expect(sortBudgetRulesByPriority([newer, older]).map((r) => r.id)).toEqual([
      "o2",
      "o1",
    ]);
  });
});
