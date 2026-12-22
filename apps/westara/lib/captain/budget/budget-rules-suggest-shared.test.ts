import { describe, expect, it } from "vitest";

import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import {
  type BudgetRuleSuggestion,
  type BudgetRuleSuggestTransaction,
  budgetRulesSuggestCallsModel,
  buildClusters,
  capTransactionsForSuggest,
  computeRulesCoverageStats,
  countRuleMatches,
  countUncoveredRuleMatches,
  filterSuggestionsWithAcceptableCategories,
  isRefusedSuggestNeedle,
  mergeGrokAndLocalSuggestions,
  proposeRulesLocal,
  resolveAcceptableRuleCategory,
  sanitizeGrokRuleSuggestions,
  scoreNeedleSpecificity,
  serializeClustersForGrokPrompt,
} from "@/lib/captain/budget/budget-rules-suggest-shared";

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
    flow: partial.flow ?? "expense",
    priority: partial.priority ?? 100,
    lastAppliedAt: partial.lastAppliedAt ?? null,
    createdAt: partial.createdAt ?? "2026-01-01T00:00:00.000Z",
  };
}

function tx(
  partial: Partial<BudgetRuleSuggestTransaction> &
    Pick<BudgetRuleSuggestTransaction, "payee" | "amount" | "category">,
): BudgetRuleSuggestTransaction {
  return {
    id: partial.id,
    payee: partial.payee,
    amount: partial.amount,
    flow: partial.flow ?? "expense",
    category: partial.category,
    bankPayee: partial.bankPayee,
    date: partial.date,
    accountId: partial.accountId,
  };
}

describe("scoreNeedleSpecificity", () => {
  it("rejects legal-entity and tiny noise tokens", () => {
    expect(scoreNeedleSpecificity("gmbh")).toBeLessThan(0.2);
    expect(scoreNeedleSpecificity("se")).toBeLessThan(0.2);
    expect(scoreNeedleSpecificity("12")).toBeLessThan(0.2);
    expect(scoreNeedleSpecificity("")).toBe(0);
  });

  it("scores real merchant brands higher", () => {
    expect(scoreNeedleSpecificity("rewe")).toBeGreaterThan(0.4);
    expect(scoreNeedleSpecificity("netflix")).toBeGreaterThan(
      scoreNeedleSpecificity("gmbh"),
    );
  });

  it("treats bare abo as too generic", () => {
    expect(scoreNeedleSpecificity("abo")).toBeLessThan(0.2);
    expect(scoreNeedleSpecificity("abo 123456")).toBeGreaterThan(0.5);
  });

  it("refuses payment rails even as two-word needles", () => {
    expect(isRefusedSuggestNeedle("paypal")).toBe(true);
    expect(isRefusedSuggestNeedle("paypal europe")).toBe(true);
    expect(isRefusedSuggestNeedle("sagt")).toBe(true);
    expect(isRefusedSuggestNeedle("rewe")).toBe(false);
    expect(isRefusedSuggestNeedle("girocard ga")).toBe(false);
    expect(isRefusedSuggestNeedle("girocard")).toBe(true);
  });
});

describe("buildClusters + proposeRulesLocal", () => {
  const germanImport: BudgetRuleSuggestTransaction[] = [
    tx({
      id: "1",
      payee: "REWE Markt München GmbH MREF:ABC123 EREF:XYZ",
      amount: 42.5,
      category: "Groceries",
    }),
    tx({
      id: "2",
      payee: "REWE Sued Filiale 12 IBAN:DE00",
      amount: 18.9,
      category: "Groceries",
    }),
    tx({
      id: "3",
      payee: "REWE CITY BERLIN",
      amount: 55.1,
      category: "Groceries",
    }),
    tx({
      id: "4",
      payee: "Shell Station Aral DE SEPA Lastschrift",
      amount: 68,
      category: "Transport",
    }),
    tx({
      id: "5",
      payee: "SHELL AUTOHOF",
      amount: 72.3,
      category: "Transport",
    }),
    tx({
      id: "6",
      payee: "Netflix.com",
      amount: 17.99,
      category: "Subscriptions",
    }),
    tx({
      id: "7",
      payee: "NETFLIX INTERNATIONAL B.V.",
      amount: 17.99,
      category: "Subscriptions",
    }),
    tx({
      id: "8",
      payee: "GEHALT ACME AG LOHN / GEHALT",
      amount: 3200,
      flow: "income",
      category: "Salary — Full-time",
    }),
    tx({
      id: "9",
      payee: "GEHALT ACME AG",
      amount: 3200,
      flow: "income",
      category: "Salary — Full-time",
    }),
    // Single one-off — should not become a rule alone
    tx({
      id: "10",
      payee: "Amazon Marketplace Bestellung",
      amount: 29,
      category: "Miscellaneous",
    }),
  ];

  it("clusters German SEPA payees onto brand needles", () => {
    const clusters = buildClusters(germanImport);
    const rewe = clusters.find((c) => c.suggestedNeedle.includes("rewe"));
    expect(rewe).toBeDefined();
    expect(rewe?.count).toBe(3);
    expect(rewe?.dominantCategory).toBe("Groceries");
    expect(rewe?.categoryConsistency).toBe(1);
    expect(rewe?.alreadyCovered).toBe(false);
  });

  it("clusters Wertpapierabrechnung on the settlement token, not the bank name", () => {
    const clusters = buildClusters([
      tx({
        id: "w1",
        payee: "Musterbank eG\nWERTPAPIERABRECHNUNG KAUF WKN 870747",
        amount: 9502.99,
        category: "Account transfer",
        date: "2026-09-02",
      }),
      tx({
        id: "w2",
        payee: "Musterbank eG\nWERTPAPIERABRECHNUNG KAUF WKN 886738",
        amount: 8844.7,
        category: "Account transfer",
        date: "2026-09-01",
      }),
    ]);
    const settlement = clusters.find(
      (c) => c.suggestedNeedle === "wertpapierabrechnung",
    );
    expect(settlement).toBeDefined();
    expect(settlement?.count).toBe(2);
    expect(settlement?.dominantCategory).toBe("Account transfer");
  });

  it("suggests an ATM needle even when a bank-name transfer rule already matches", () => {
    const slips = [
      tx({
        id: "a1",
        payee:
          "MUSTERBANK EG\nMUSTERBANK EG Musterstadt CRS/Musterstadt/DE 11.09.2026/12:00 girocard GA 37040044/00",
        amount: 1000,
        category: "Account transfer",
        date: "2026-09-11",
        accountId: "giro",
      }),
      tx({
        id: "a2",
        payee:
          "MUSTERBANK EG\nMUSTERBANK EG Musterweg/Musterstadt/DE 13.09.2026/15:31 girocard GA 37040044/00",
        amount: 1000,
        category: "Account transfer",
        date: "2026-09-13",
        accountId: "giro",
      }),
    ];
    const bankRule = rule({
      payeeContains: "musterbank",
      category: "Account transfer",
      priority: 200,
    });
    const clusters = buildClusters(slips, [bankRule]);
    expect(
      clusters.find((c) => c.suggestedNeedle === "girocard ga")?.count,
    ).toBe(2);
    const suggestion = proposeRulesLocal(clusters, [bankRule], {
      matchUniverse: slips,
    }).find((s) => s.payeeContains === "girocard ga");
    expect(suggestion?.cashWithdrawal).toBe(true);
    expect(suggestion?.category).toBe("Miscellaneous");
    expect(suggestion?.priority).toBe(220);
    expect(suggestion?.hostAccountIds).toEqual(["giro"]);
    expect(suggestion?.amountMin ?? null).toBeNull();
  });

  it("proposes a cash rule from a single girocard GA slip", () => {
    const slips = [
      tx({
        id: "a1",
        payee:
          "VR REGIONALBANK EG Hauptstr. 1/Neustadt/DE 14.10.2026/12:00 girocard GA 50000000/1",
        amount: 20,
        category: "Miscellaneous",
        date: "2026-10-14",
        accountId: "giro",
      }),
    ];
    const clusters = buildClusters(slips);
    expect(
      clusters.find((c) => c.suggestedNeedle === "girocard ga")?.count,
    ).toBe(1);
    const suggestion = proposeRulesLocal(clusters, [], {
      matchUniverse: slips,
    }).find((s) => s.payeeContains === "girocard ga");
    expect(suggestion?.cashWithdrawal).toBe(true);
    expect(suggestion?.category).toBe("Miscellaneous");
    expect(suggestion?.matchPreviewCount).toBe(1);
    expect(suggestion?.confidence).toBe("high");
  });

  it("proposes a bare GA terminal mark on one hit", () => {
    const slips = [
      tx({
        id: "g1",
        payee: "GA 12345678",
        amount: 50,
        category: "Transport",
        date: "2026-10-14",
      }),
    ];
    const suggestion = proposeRulesLocal(buildClusters(slips), [], {
      matchUniverse: slips,
    }).find((s) => s.payeeContains === "ga");
    expect(suggestion?.cashWithdrawal).toBe(true);
    expect(suggestion?.matchPreviewCount).toBe(1);
    expect(suggestion?.confidence).toBe("high");
  });

  it("keeps a one-hit ATM slip when eight other rules fill the cap", () => {
    const brands = [
      { brand: "rewe", category: "Groceries" },
      { brand: "edeka", category: "Groceries" },
      { brand: "aldi", category: "Groceries" },
      { brand: "lidl", category: "Groceries" },
      { brand: "rossmann", category: "Groceries" },
      { brand: "shell", category: "Transport" },
      { brand: "netflix", category: "Subscriptions" },
      { brand: "spotify", category: "Subscriptions" },
    ] as const;
    const rows: BudgetRuleSuggestTransaction[] = [];
    for (const { brand, category } of brands) {
      for (let n = 0; n < 3; n++) {
        rows.push(
          tx({
            id: `${brand}-${n}`,
            payee: `${brand} markt ${n}`,
            amount: 12 + n,
            category,
            date: n === 2 ? "2026-09-02" : "2026-09-01",
          }),
        );
      }
    }
    rows.push(
      tx({
        id: "atm",
        payee:
          "VR REGIONALBANK EG Hauptstr. 1/Neustadt/DE 14.10.2026/12:00 girocard GA 50000000/1",
        amount: 20,
        category: "Miscellaneous",
        date: "2026-10-14",
      }),
    );
    const clusters = buildClusters(rows);

    const withUniverse = proposeRulesLocal(clusters, [], {
      matchUniverse: rows,
    });
    expect(
      withUniverse.find((s) => s.payeeContains === "girocard ga")
        ?.cashWithdrawal,
    ).toBe(true);
    expect(withUniverse.filter((s) => !s.cashWithdrawal)).toHaveLength(8);

    const withoutUniverse = proposeRulesLocal(clusters);
    expect(
      withoutUniverse.find((s) => s.payeeContains === "girocard ga")
        ?.cashWithdrawal,
    ).toBe(true);
    expect(withoutUniverse.filter((s) => !s.cashWithdrawal)).toHaveLength(8);
  });

  it("still drops a one-hit ordinary merchant", () => {
    const rows = [
      tx({
        id: "m1",
        payee: "Blumen Meier",
        amount: 18,
        category: "Miscellaneous",
        date: "2026-10-14",
      }),
    ];
    expect(
      proposeRulesLocal(buildClusters(rows), [], { matchUniverse: rows }),
    ).toEqual([]);
  });

  it("clusters Empfänger + remittance Abo bookings onto the id phrase", () => {
    const clusters = buildClusters([
      tx({
        id: "s1",
        payee:
          "Stadtwerke Verkehrsgesellschaft mbH\nAbo 123456-2-082026-1 V-123456-2",
        amount: 49,
        category: "Subscriptions",
      }),
      tx({
        id: "s2",
        payee: "Abo 123456-2-072026-1 V-123456-2",
        amount: 49,
        category: "Subscriptions",
      }),
    ]);
    const abo = clusters.find((c) => c.suggestedNeedle === "abo 123456");
    expect(abo).toBeDefined();
    expect(abo?.count).toBe(2);
    expect(clusters.find((c) => c.suggestedNeedle === "abo")).toBeUndefined();
    expect(
      clusters.find((c) => c.suggestedNeedle === "stadtwerke"),
    ).toBeUndefined();
  });

  it("proposes create rules for strong clusters and skips singles", () => {
    const clusters = buildClusters(germanImport);
    const suggestions = proposeRulesLocal(clusters);
    expect(suggestions.length).toBeGreaterThanOrEqual(2);
    expect(suggestions.every((s) => s.action === "create")).toBe(true);
    expect(suggestions.every((s) => s.payeeContains.length >= 2)).toBe(true);
    // Amazon one-off should not appear
    expect(
      suggestions.find((s) => s.payeeContains.includes("amazon")),
    ).toBeUndefined();
    // High confidence groceries / subscriptions preferred
    const rewe = suggestions.find((s) => s.payeeContains.includes("rewe"));
    expect(rewe?.confidence).toMatch(/high|medium/);
    expect(rewe?.category).toBe("Groceries");
  });

  it("skips clusters already covered by existing rules", () => {
    const existing = [
      rule({
        id: "r-rewe",
        payeeContains: "rewe",
        category: "Groceries",
      }),
    ];
    const clusters = buildClusters(germanImport, existing);
    const rewe = clusters.find((c) => c.suggestedNeedle.includes("rewe"));
    expect(rewe).toBeUndefined();
    const suggestions = proposeRulesLocal(clusters, existing);
    expect(
      suggestions.find((s) => s.payeeContains.includes("rewe")),
    ).toBeUndefined();
  });

  it("treats Anzeige-als titles as covered when bankPayee still matches", () => {
    const existing = [
      rule({
        id: "r-rewe",
        payeeContains: "rewe markt",
        category: "Groceries",
      }),
    ];
    const renamed = [
      tx({
        payee: "Wochenmarkt",
        bankPayee: "REWE MARKT MUENCHEN GmbH",
        amount: 10,
        category: "Groceries",
      }),
      tx({
        payee: "Wochenmarkt",
        bankPayee: "REWE MARKT CITY",
        amount: 12,
        category: "Groceries",
      }),
    ];
    const clusters = buildClusters(renamed, existing);
    expect(
      clusters.find((c) => c.suggestedNeedle.includes("rewe")),
    ).toBeUndefined();
    expect(
      clusters.find((c) => c.suggestedNeedle.includes("wochenmarkt")),
    ).toBeUndefined();
    expect(proposeRulesLocal(clusters, existing)).toEqual([]);
  });

  it("does not shorten a working specific needle when leftovers are none", () => {
    const existing = [
      rule({
        id: "r-rewe",
        payeeContains: "rewe markt",
        category: "Groceries",
      }),
    ];
    const covered = [
      tx({ payee: "REWE MARKT A", amount: 10, category: "Groceries" }),
      tx({ payee: "REWE MARKT B", amount: 12, category: "Groceries" }),
      tx({ payee: "REWE MARKT C", amount: 14, category: "Groceries" }),
    ];
    const suggestions = proposeRulesLocal(
      buildClusters(covered, existing),
      existing,
    );
    expect(suggestions.find((s) => s.payeeContains === "rewe")).toBeUndefined();
  });

  it("broadens a specific needle only when uncovered variants remain", () => {
    const existing = [
      rule({
        id: "r-rewe",
        payeeContains: "rewe markt",
        category: "Groceries",
      }),
    ];
    const mixed = [
      tx({ payee: "REWE MARKT A", amount: 10, category: "Groceries" }),
      tx({ payee: "REWE CITY BERLIN", amount: 18, category: "Groceries" }),
      tx({ payee: "REWE CITY MUENCHEN", amount: 22, category: "Groceries" }),
    ];
    const suggestions = proposeRulesLocal(
      buildClusters(mixed, existing),
      existing,
      { matchUniverse: mixed },
    );
    const rewe = suggestions.find((s) => s.payeeContains === "rewe");
    expect(rewe?.action).toBe("update");
    expect(rewe?.existingRuleId).toBe("r-rewe");
    expect(rewe?.matchPreviewCount).toBe(2);
  });

  it("does not propose a paypal rail rule for PayPal *merchant lines", () => {
    const rows = [
      tx({
        payee: "PayPal *NETFLIX",
        amount: 17.99,
        category: "Subscriptions",
      }),
      tx({
        payee: "PayPal *NETFLIX",
        amount: 17.99,
        category: "Subscriptions",
      }),
    ];
    const suggestions = proposeRulesLocal(buildClusters(rows));
    expect(
      suggestions.find((s) => s.payeeContains.includes("paypal")),
    ).toBeUndefined();
    expect(
      suggestions.find((s) => s.payeeContains.includes("netflix"))?.category,
    ).toBe("Subscriptions");
  });

  it("skips two bookings on the same day", () => {
    const rows = [
      tx({
        payee: "REWE A",
        amount: 10,
        category: "Groceries",
        date: "2026-07-01",
      }),
      tx({
        payee: "REWE B",
        amount: 12,
        category: "Groceries",
        date: "2026-07-01",
      }),
    ];
    expect(proposeRulesLocal(buildClusters(rows))).toEqual([]);
  });

  it("skips mixed-category merchants below the consistency floor", () => {
    const rows = [
      tx({ payee: "Amazon Prime", amount: 8.99, category: "Subscriptions" }),
      tx({
        payee: "Amazon Marketplace A",
        amount: 40,
        category: "Home & Repairs",
      }),
      tx({
        payee: "Amazon Marketplace B",
        amount: 22,
        category: "Miscellaneous",
      }),
    ];
    expect(
      proposeRulesLocal(buildClusters(rows)).find((s) =>
        s.payeeContains.includes("amazon"),
      ),
    ).toBeUndefined();
  });

  it("counts only uncovered hits for matchPreviewCount", () => {
    const existing = [
      rule({ id: "r-rewe", payeeContains: "rewe", category: "Groceries" }),
    ];
    const candidate = {
      payeeContains: "rewe",
      amountMin: null,
      amountMax: null,
      category: "Groceries",
      flow: "expense" as const,
    };
    expect(countRuleMatches(candidate, germanImport)).toBe(3);
    expect(countUncoveredRuleMatches(candidate, germanImport, existing)).toBe(
      0,
    );
  });

  it("prefers update when a similar rule exists with wrong category", () => {
    const existing = [
      rule({
        id: "r-rewe",
        payeeContains: "rewe",
        category: "Restaurants",
      }),
    ];
    // Covered check fails because category mismatch → not alreadyCovered
    const clusters = buildClusters(germanImport, existing);
    const suggestions = proposeRulesLocal(clusters, existing);
    const rewe = suggestions.find((s) => s.payeeContains.includes("rewe"));
    expect(rewe?.action).toBe("update");
    expect(rewe?.existingRuleId).toBe("r-rewe");
    expect(rewe?.category).toBe("Groceries");
    expect(rewe?.rationale).toMatch(/update/i);
  });

  it("adds amount bands for fixed subscription-like amounts", () => {
    const clusters = buildClusters(germanImport);
    const netflix = clusters.find((c) => c.suggestedNeedle.includes("netflix"));
    expect(netflix?.amountBand).toBeDefined();
    expect(netflix?.amountBand?.min).toBe(17.99);
    expect(netflix?.amountBand?.max).toBe(17.99);

    const rewe = clusters.find((c) => c.suggestedNeedle.includes("rewe"));
    // Groceries: variable amounts → no band
    expect(rewe?.amountBand).toBeUndefined();
  });

  it("countRuleMatches uses substring + amount bounds", () => {
    const candidate = {
      payeeContains: "rewe",
      amountMin: null,
      amountMax: null,
      category: "Groceries",
      flow: "expense" as const,
    };
    expect(countRuleMatches(candidate, germanImport)).toBe(3);
  });

  it("computes coverage and projected coverage", () => {
    const existing = [
      rule({ id: "r-rewe", payeeContains: "rewe", category: "Groceries" }),
    ];
    const clusters = buildClusters(germanImport, existing);
    const suggestions = proposeRulesLocal(clusters, existing);
    const stats = computeRulesCoverageStats(
      germanImport,
      existing,
      suggestions,
    );
    expect(stats.totalTransactions).toBe(germanImport.length);
    expect(stats.coveredCount).toBeGreaterThanOrEqual(3);
    expect(stats.coveragePct).not.toBeNull();
    expect(stats.projectedCoveredCount).toBeGreaterThanOrEqual(
      stats.coveredCount,
    );
  });

  it("returns empty suggestions when nothing strong remains", () => {
    const onlyCovered = [
      tx({ payee: "REWE A", amount: 10, category: "Groceries" }),
      tx({ payee: "REWE B", amount: 12, category: "Groceries" }),
    ];
    const existing = [rule({ payeeContains: "rewe", category: "Groceries" })];
    const suggestions = proposeRulesLocal(
      buildClusters(onlyCovered, existing),
      existing,
    );
    expect(suggestions).toEqual([]);
  });

  it("skips clusters whose dominant category is not in the household list", () => {
    const junk = [
      tx({ payee: "Living GmbH A", amount: 100, category: "Living" }),
      tx({ payee: "Living GmbH B", amount: 110, category: "Living" }),
      tx({ payee: "Living GmbH C", amount: 120, category: "Living" }),
      tx({ payee: "REWE A", amount: 20, category: "Groceries" }),
      tx({ payee: "REWE B", amount: 22, category: "Groceries" }),
      tx({ payee: "REWE C", amount: 24, category: "Groceries" }),
    ];
    const suggestions = proposeRulesLocal(buildClusters(junk));
    expect(suggestions.find((s) => s.category === "Living")).toBeUndefined();
    expect(
      suggestions.find((s) => s.payeeContains.includes("rewe"))?.category,
    ).toBe("Groceries");
  });

  it("allows household custom categories when provided", () => {
    const custom = [
      {
        label: "Living",
        flow: "expense" as const,
        defaultKind: "variable" as const,
        defaultRecurrence: "monthly" as const,
      },
    ];
    const rows = [
      tx({ payee: "Living GmbH A", amount: 100, category: "Living" }),
      tx({ payee: "Living GmbH B", amount: 110, category: "Living" }),
      tx({ payee: "Living GmbH C", amount: 120, category: "Living" }),
    ];
    const suggestions = proposeRulesLocal(buildClusters(rows), [], {
      customCategories: custom,
    });
    expect(
      suggestions.find((s) => s.payeeContains.includes("living"))?.category,
    ).toBe("Living");
  });
});

describe("resolveAcceptableRuleCategory", () => {
  it("normalizes legacy aliases and rejects free-text labels", () => {
    expect(resolveAcceptableRuleCategory("Food", "expense")).toBe("Groceries");
    expect(resolveAcceptableRuleCategory("Living", "expense")).toBeNull();
    expect(
      resolveAcceptableRuleCategory("Living", "expense", [
        {
          label: "Living",
          flow: "expense",
          defaultKind: "variable",
          defaultRecurrence: "monthly",
        },
      ]),
    ).toBe("Living");
  });

  it("filterSuggestionsWithAcceptableCategories drops junk categories", () => {
    const filtered = filterSuggestionsWithAcceptableCategories([
      {
        action: "create",
        payeeContains: "living",
        category: "Living",
        flow: "expense",
        rationale: "junk",
        matchPreviewCount: 3,
        confidence: "high",
        clusterId: "c1",
      },
      {
        action: "create",
        payeeContains: "rewe",
        category: "Food",
        flow: "expense",
        rationale: "alias",
        matchPreviewCount: 3,
        confidence: "high",
        clusterId: "c2",
      },
    ]);
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.category).toBe("Groceries");
    expect(filtered[0]?.payeeContains).toBe("rewe");
  });
});

describe("sanitizeGrokRuleSuggestions", () => {
  const clusters = buildClusters([
    tx({
      payee: "REWE Markt München GmbH",
      amount: 40,
      category: "Groceries",
    }),
    tx({ payee: "REWE CITY", amount: 22, category: "Groceries" }),
    tx({ payee: "Netflix.com", amount: 17.99, category: "Subscriptions" }),
    tx({
      payee: "NETFLIX INTERNATIONAL",
      amount: 17.99,
      category: "Subscriptions",
    }),
  ]);

  it("drops generic needles and skip actions", () => {
    const rewe = clusters.find((c) => c.suggestedNeedle.includes("rewe"));
    expect(rewe).toBeDefined();
    const sanitized = sanitizeGrokRuleSuggestions(
      [
        {
          action: "create",
          payeeContains: "gmbh",
          category: "Groceries",
          flow: "expense",
          rationale: "bad",
          confidence: "high",
          clusterId: rewe?.id ?? "expense::rewe",
        },
        {
          action: "skip",
          payeeContains: "rewe",
          category: "Groceries",
          flow: "expense",
          rationale: "skip",
          confidence: "low",
          clusterId: rewe?.id ?? "expense::rewe",
        },
        {
          action: "create",
          payeeContains: "rewe",
          category: "Groceries",
          flow: "expense",
          rationale: "8 tx · Groceries",
          confidence: "high",
          clusterId: rewe?.id ?? "expense::rewe",
        },
      ],
      clusters,
    );
    expect(sanitized).toHaveLength(1);
    expect(sanitized[0]?.payeeContains).toBe("rewe");
  });

  it("links updates to existing rules and rejects exact duplicates", () => {
    const rewe = clusters.find((c) => c.suggestedNeedle.includes("rewe"));
    const existing = [
      rule({
        id: "11111111-1111-1111-1111-111111111111",
        payeeContains: "rewe",
        category: "Restaurants",
      }),
    ];
    const sanitized = sanitizeGrokRuleSuggestions(
      [
        {
          action: "update",
          payeeContains: "rewe",
          category: "Groceries",
          flow: "expense",
          rationale: "fix category",
          confidence: "high",
          existingRuleId: "11111111-1111-1111-1111-111111111111",
          clusterId: rewe?.id ?? "expense::rewe",
        },
      ],
      clusters,
      existing,
    );
    expect(sanitized[0]?.action).toBe("update");
    expect(sanitized[0]?.existingRuleId).toBe(
      "11111111-1111-1111-1111-111111111111",
    );
    expect(sanitized[0]?.category).toBe("Groceries");

    const dup = sanitizeGrokRuleSuggestions(
      [
        {
          action: "create",
          payeeContains: "rewe",
          category: "Restaurants",
          flow: "expense",
          rationale: "dup",
          confidence: "high",
          clusterId: rewe?.id ?? "expense::rewe",
        },
      ],
      clusters,
      [
        rule({
          id: "11111111-1111-1111-1111-111111111111",
          payeeContains: "rewe",
          category: "Restaurants",
        }),
      ],
    );
    // create with same needle/category becomes update or exact drop —
    // same needle+category+null amounts → exact duplicate drop
    expect(dup).toHaveLength(0);
  });

  it("serializes clusters without dumping full ledger noise", () => {
    const text = serializeClustersForGrokPrompt(clusters);
    expect(text).toContain("needle=");
    expect(text).toContain("count=");
    expect(text.length).toBeLessThan(2000);
  });

  it("serializes Girocard examples as the merchant headline", () => {
    const slipClusters = buildClusters(
      [
        tx({
          payee: "REWE SAGT DANKE. 40000001/Musterweg\nKartenzahlung",
          amount: 12,
          category: "Groceries",
        }),
        tx({
          payee: "REWE SAGT DANKE. 44400003/Louis-Appi/Fra\nKartenzahlung",
          amount: 18,
          category: "Groceries",
        }),
      ],
      [],
    );
    const text = serializeClustersForGrokPrompt(slipClusters);
    expect(text).toContain("REWE SAGT DANKE");
    expect(text).not.toContain("40000001");
  });

  it("never serializes a bare IBAN payee into the Grok prompt", () => {
    const ibanClusters = buildClusters(
      [
        tx({ payee: "DE89370400440532013000", amount: 50, category: "Rent" }),
        tx({ payee: "DE89370400440532013000", amount: 50, category: "Rent" }),
      ],
      [],
    );
    const text = serializeClustersForGrokPrompt(ibanClusters);
    expect(text).not.toMatch(/DE89\s?3704/i);
    expect(text).not.toContain("0532013000");
  });
});

describe("capTransactionsForSuggest", () => {
  it("keeps newest dates when over the cap", () => {
    const rows = Array.from({ length: 5 }, (_, i) => ({
      date: `2026-0${i + 1}-01`,
      amount: 10 + i,
    }));
    const capped = capTransactionsForSuggest(rows, 3);
    expect(capped).toHaveLength(3);
    expect(capped[0]?.date).toBe("2026-05-01");
  });
});

describe("mergeGrokAndLocalSuggestions", () => {
  function suggestion(
    partial: Partial<BudgetRuleSuggestion> &
      Pick<BudgetRuleSuggestion, "clusterId" | "payeeContains" | "category">,
  ): BudgetRuleSuggestion {
    return {
      action: partial.action ?? "create",
      payeeContains: partial.payeeContains,
      amountMin: partial.amountMin ?? null,
      amountMax: partial.amountMax ?? null,
      category: partial.category,
      flow: partial.flow ?? "expense",
      rationale: partial.rationale ?? "test",
      matchPreviewCount: partial.matchPreviewCount ?? 3,
      confidence: partial.confidence ?? "medium",
      clusterId: partial.clusterId,
      existingRuleId: partial.existingRuleId,
      cashWithdrawal: partial.cashWithdrawal,
      origin: partial.origin,
    };
  }

  it("keeps a local cluster the model omitted and a grok-only cluster", () => {
    const local = [
      suggestion({
        clusterId: "expense::rewe",
        payeeContains: "rewe",
        category: "Groceries",
        confidence: "high",
      }),
      suggestion({
        clusterId: "expense::shell",
        payeeContains: "shell",
        category: "Transport",
        confidence: "medium",
      }),
    ];
    const grok = [
      suggestion({
        clusterId: "expense::rewe",
        payeeContains: "rewe markt",
        category: "Groceries",
        confidence: "high",
        amountMin: null,
        amountMax: null,
        origin: "grok",
      }),
      suggestion({
        clusterId: "expense::aldi",
        payeeContains: "aldi",
        category: "Groceries",
        confidence: "medium",
        origin: "grok",
      }),
    ];
    const merged = mergeGrokAndLocalSuggestions(local, grok);
    expect(
      merged.find((s) => s.clusterId === "expense::rewe")?.payeeContains,
    ).toBe("rewe markt");
    expect(merged.some((s) => s.clusterId === "expense::shell")).toBe(true);
    expect(merged.some((s) => s.clusterId === "expense::aldi")).toBe(true);
  });

  it("keeps an Art. 9 local row and leaves its origin unset", () => {
    const local = [
      suggestion({
        clusterId: "expense::apotheke",
        payeeContains: "apotheke",
        category: "Health & Medical",
        confidence: "high",
      }),
    ];
    const grok = [
      suggestion({
        clusterId: "expense::apotheke",
        payeeContains: "apotheke",
        category: "Health & Medical",
        confidence: "high",
        origin: "grok",
      }),
      suggestion({
        clusterId: "expense::rewe",
        payeeContains: "rewe",
        category: "Groceries",
        origin: "grok",
      }),
    ];
    const merged = mergeGrokAndLocalSuggestions(local, grok);
    const art9 = merged.find((s) => s.clusterId === "expense::apotheke");
    expect(art9?.origin).toBeUndefined();
    expect(merged.some((s) => s.clusterId === "expense::rewe")).toBe(true);
  });

  it("drops exact and broader same-category rows", () => {
    const local = [
      suggestion({
        clusterId: "expense::shell",
        payeeContains: "shell",
        category: "Transport",
      }),
      suggestion({
        clusterId: "expense::rewe",
        payeeContains: "rewe",
        category: "Groceries",
      }),
      suggestion({
        clusterId: "expense::rewe-markt",
        payeeContains: "rewe markt",
        category: "Groceries",
      }),
    ];
    const existingRules = [
      {
        id: "rule-rewe",
        payeeContains: "rewe",
        amountMin: null,
        amountMax: null,
        category: "Groceries",
        flow: "expense" as const,
        priority: 100,
        lastAppliedAt: null,
        createdAt: "2020-01-01T00:00:00.000Z",
      },
    ];
    const merged = mergeGrokAndLocalSuggestions(local, [], { existingRules });
    expect(merged.map((s) => s.clusterId)).toEqual(["expense::shell"]);
  });

  it("keeps the cash pin first outside the non-pin cap", () => {
    const pin = suggestion({
      clusterId: "expense::cash",
      payeeContains: "geldautomat",
      category: "Miscellaneous",
      confidence: "low",
      matchPreviewCount: 1,
      cashWithdrawal: true,
    });
    const local = [
      pin,
      suggestion({
        clusterId: "expense::a",
        payeeContains: "alpha",
        category: "Groceries",
        confidence: "high",
        matchPreviewCount: 9,
      }),
      suggestion({
        clusterId: "expense::b",
        payeeContains: "bravo",
        category: "Transport",
        confidence: "high",
        matchPreviewCount: 8,
      }),
      suggestion({
        clusterId: "expense::c",
        payeeContains: "charlie",
        category: "Fees",
        confidence: "high",
        matchPreviewCount: 7,
      }),
    ];
    const merged = mergeGrokAndLocalSuggestions(local, [], {
      maxSuggestions: 2,
    });
    expect(merged).toHaveLength(3);
    expect(merged[0]?.clusterId).toBe("expense::cash");
    expect(merged.map((s) => s.clusterId)).toEqual([
      "expense::cash",
      "expense::a",
      "expense::b",
    ]);
  });

  it("does not call the model for a multi-member booking set", () => {
    expect(budgetRulesSuggestCallsModel(true)).toBe(false);
    expect(budgetRulesSuggestCallsModel(false)).toBe(true);
  });

  it("falls back to local when Grok returns nothing", () => {
    const local = [
      suggestion({
        clusterId: "expense::rewe",
        payeeContains: "rewe",
        category: "Groceries",
        confidence: "high",
      }),
    ];
    const merged = mergeGrokAndLocalSuggestions(local, []);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.payeeContains).toBe("rewe");
  });
});
