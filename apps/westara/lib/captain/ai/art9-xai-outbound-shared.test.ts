import { describe, expect, it } from "vitest";

import {
  art9MatcherHitsTx,
  art9RuleSuggestClusterHitsMatcher,
  buildArt9XaiOutboundForInsights,
  createArt9XaiOutboundMaskState,
  filterExistingRulesForXaiOutbound,
  filterInsightCategoryBreakdownForXaiOutbound,
  formatOutboundCategoryListForXai,
  maskCategoryForXaiOutbound,
  maskPayeeForXaiOutbound,
  partitionBankCsvTransactionsForXai,
  pickBankCsvPromptSampleRows,
} from "@/lib/captain/ai/art9-xai-outbound-shared";
import type { BudgetRuleSuggestCluster } from "@/lib/captain/budget/budget-rules-suggest-engine-shared";

describe("art9-xai-outbound-shared", () => {
  it("treats TK Maxx, Gartenpflege, and Autopflege as non–Art. 9", () => {
    expect(
      art9MatcherHitsTx({
        category: "Shopping",
        payee: "TK Maxx Berlin",
      }),
    ).toBe(false);
    expect(
      art9MatcherHitsTx({
        category: "Home & Repairs",
        payee: "Gartenpflege Müller",
      }),
    ).toBe(false);
    expect(
      art9MatcherHitsTx({
        category: "Transport",
        payee: "Autopflege Schmidt",
      }),
    ).toBe(false);
  });

  it("flags Arztpraxis and Health & Medical for outbound handling", () => {
    expect(
      art9MatcherHitsTx({
        category: "Health & Medical",
        payee: "REWE",
      }),
    ).toBe(true);
    expect(
      art9MatcherHitsTx({
        category: "Groceries",
        payee: "Arztpraxis Dr. Example",
      }),
    ).toBe(true);
  });

  it("masks categories in automatic mode", () => {
    const ctx = buildArt9XaiOutboundForInsights("de", {});
    const state = createArt9XaiOutboundMaskState();
    expect(maskCategoryForXaiOutbound("Health & Medical", ctx, state)).toBe(
      "Geschützte Kategorie 1",
    );
    expect(maskPayeeForXaiOutbound("Arztpraxis Nord", ctx, state)).toBe(
      "Geschützte Kategorie 2",
    );
  });

  it("sends Personal Care by its name and still hides Health & Medical", () => {
    const ctx = buildArt9XaiOutboundForInsights("de", {});
    const state = createArt9XaiOutboundMaskState();
    expect(maskCategoryForXaiOutbound("Personal Care", ctx, state)).toBe(
      "Personal Care",
    );
    expect(art9MatcherHitsTx({ category: "Personal Care", payee: "dm" })).toBe(
      false,
    );
    expect(
      art9MatcherHitsTx({ category: "Personal Care", payee: "Apotheke Nord" }),
    ).toBe(true);
  });

  it("reveals focus category on user-triggered insights", () => {
    const ctx = buildArt9XaiOutboundForInsights("de", {
      focusCategory: "Health & Medical",
    });
    const state = createArt9XaiOutboundMaskState();
    expect(maskCategoryForXaiOutbound("Health & Medical", ctx, state)).toBe(
      "Health & Medical",
    );
  });

  it("drops Art. 9 categories from automatic insights notable swings", () => {
    const ctx = buildArt9XaiOutboundForInsights("de", {});
    const rows = [
      { category: "Health & Medical", planned: 1, actual: 9 },
      { category: "Groceries", planned: 2, actual: 3 },
    ];
    expect(filterInsightCategoryBreakdownForXaiOutbound(rows, ctx)).toEqual([
      rows[1],
    ]);
    expect(
      filterInsightCategoryBreakdownForXaiOutbound(rows, {
        ...ctx,
        mode: "user_ask",
      }),
    ).toEqual(rows);
  });

  it("flags rule-suggest clusters that hit the Art. 9 matcher", () => {
    const cluster: BudgetRuleSuggestCluster = {
      id: "c1",
      corePayee: "REWE",
      suggestedNeedle: "rewe",
      flow: "expense",
      count: 3,
      totalAmount: 90,
      dominantCategory: "Health & Medical",
      categoryConsistency: 1,
      alreadyCovered: false,
      distinctDateCount: 3,
      exampleTransactions: [{ payee: "REWE", amount: 30 }],
      hostAccountIds: [],
    };
    expect(art9RuleSuggestClusterHitsMatcher(cluster)).toBe(true);
  });

  it("partitions bank CSV rows and never picks Art. 9 samples", () => {
    const txs = [
      {
        id: "a",
        description: "Arztpraxis",
        category: "Health & Medical",
      },
      { id: "b", description: "TK Maxx", category: "Shopping" },
      { id: "c", description: "REWE", category: "Groceries" },
      { id: "d", description: "Shell", category: "Transport" },
      { id: "e", description: "Aldi", category: "Groceries" },
    ];
    const { forGrok, excluded } = partitionBankCsvTransactionsForXai(txs);
    expect(excluded.map((t) => t.id)).toEqual(["a"]);
    expect(forGrok.map((t) => t.id)).toEqual(["b", "c", "d", "e"]);
    const samples = pickBankCsvPromptSampleRows(forGrok, 3);
    expect(samples.every((s) => s.id !== "a")).toBe(true);
    expect(samples).toHaveLength(3);
  });

  it("drops Art. 9 rules and Art. 9 labels from outbound catalogs", () => {
    const ctx = {
      locale: "de" as const,
      mode: "user_ask" as const,
      latestUserMessage: "",
    };
    const state = createArt9XaiOutboundMaskState();
    const rules = filterExistingRulesForXaiOutbound([
      { category: "Health & Medical", payeeContains: "rewe" },
      { category: "Groceries", payeeContains: "psychotherapie schmidt" },
    ]);
    expect(rules).toEqual([]);
    const labels = formatOutboundCategoryListForXai(
      ["Groceries", "Health & Medical", "Psychotherapie", "Donations", "Rent"],
      ctx,
      state,
    );
    expect(labels).toEqual(["Groceries", "Rent"]);
    expect(labels).not.toContain("Health & Medical");
    expect(labels).not.toContain("Donations");
    expect(labels.some((l) => l.startsWith("Geschützte Kategorie"))).toBe(
      false,
    );
  });
});
