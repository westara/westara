import { describe, expect, it } from "vitest";
import {
  buildLocalBridgeInsights,
  buildLocalBudgetInsights,
  buildLocalFleetInsights,
  gateInsightInvestActions,
  privacyRulesForInsightsScope,
  sanitizeInsightHref,
  slugifyInsightId,
} from "@/lib/captain/ai/ai-insights-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

const budgetRows: BudgetEntryRow[] = [
  {
    id: "1",
    year: 2025,
    month: 1,
    category: "Groceries",
    flow: "expense",
    entryKind: "variable",
    recurrence: null,
    planned: 400,
    actual: 328,
    variance: -72,
    notes: null,
    updatedAt: "2025-01-10T00:00:00.000Z",
  },
  {
    id: "2",
    year: 2025,
    month: 1,
    category: "Housing",
    flow: "expense",
    entryKind: "fixed",
    recurrence: "monthly",
    planned: 1000,
    actual: 1050,
    variance: 50,
    notes: null,
    updatedAt: "2025-01-12T00:00:00.000Z",
  },
  {
    id: "3",
    year: 2025,
    month: 2,
    category: "Groceries",
    flow: "expense",
    entryKind: "variable",
    recurrence: null,
    planned: 400,
    actual: 420,
    variance: 20,
    notes: null,
    updatedAt: "2025-02-05T00:00:00.000Z",
  },
];

describe("sanitizeInsightHref", () => {
  it("allows captain internal paths", () => {
    expect(sanitizeInsightHref("/budget/spend")).toBe("/budget/spend");
    expect(sanitizeInsightHref("/fleet?highlight=MSTR")).toBe(
      "/fleet?highlight=MSTR",
    );
  });

  it("blocks external and protocol URLs", () => {
    expect(sanitizeInsightHref("https://evil.com")).toBeNull();
    expect(sanitizeInsightHref("//evil.com")).toBeNull();
    expect(sanitizeInsightHref("javascript:alert(1)")).toBeNull();
    expect(sanitizeInsightHref("/unknown-page")).toBeNull();
  });
});

describe("slugifyInsightId", () => {
  it("normalizes unsafe ids for DOM anchors", () => {
    expect(slugifyInsightId("Budget MoM!!")).toBe("budget-mom");
    expect(slugifyInsightId("")).toBe("insight");
  });
});

describe("buildLocalBudgetInsights", () => {
  it("returns empty-state guidance when no entries for period", () => {
    const result = buildLocalBudgetInsights(budgetRows, 2024, 6);
    expect(result.source).toBe("local");
    expect(result.cards[0]?.id).toBe("budget-empty");
  });

  it("surfaces win/watch/next for active month", () => {
    const result = buildLocalBudgetInsights(budgetRows, 2025, 1);
    expect(result.headline).toContain("2025");
    expect(result.cards.some((c) => c.id === "budget-spend-rate")).toBe(true);
    // Housing is exactly 105% — not overspend (>105); watch is top category
    expect(
      result.cards.some(
        (c) => c.id === "budget-top-category" || c.id === "budget-overspend",
      ),
    ).toBe(true);
    expect(result.cards.some((c) => c.id === "budget-next")).toBe(true);
    expect(result.cards.length).toBeLessThanOrEqual(3);
  });

  it("scopes headline and cards when focusCategory is set", () => {
    const result = buildLocalBudgetInsights(budgetRows, 2025, 1, undefined, {
      focusCategory: "Groceries",
    });
    expect(result.headline).toContain("Groceries");
    const links = result.cards.flatMap((c) => c.actions.map((a) => a.href));
    expect(links.some((h) => h?.includes("category=Groceries"))).toBe(true);
  });

  it("uses payee watch when transactions provided and no overspend", () => {
    const result = buildLocalBudgetInsights(budgetRows, 2025, 1, undefined, {
      transactions: [
        {
          date: "2025-01-05",
          payee: "REWE",
          amount: 80,
          flow: "expense",
          category: "Groceries",
        },
        {
          date: "2025-01-08",
          payee: "REWE",
          amount: 90,
          flow: "expense",
          category: "Groceries",
        },
      ],
    });
    // Overall under plan + no category >105% → payee watch when txs present
    const watch = result.cards.find((c) => c.id === "budget-top-category");
    expect(watch?.title.toLowerCase()).toContain("rewe");
  });

  it("aggregates all months when month is omitted (year-All)", () => {
    const result = buildLocalBudgetInsights(budgetRows, 2025, null);
    expect(result.periodLabel).toBe("2025");
    expect(result.cards.some((c) => c.id === "budget-spend-rate")).toBe(true);
    // Year scope links back to Actuals All
    const link = result.cards
      .flatMap((c) => c.actions)
      .find((a) => a.href?.includes("month=all"));
    expect(link?.href).toMatch(/\/budget\/spend\?year=2025&month=all/);
  });
});

describe("buildLocalBridgeInsights", () => {
  it("handles empty fleet", () => {
    const result = buildLocalBridgeInsights({
      totalAum: 0,
      dayChangePct: 0,
      btcWeightPct: 0,
      momentumAvg: null,
      positionCount: 0,
      hasPortfolioAccount: true,
    });
    expect(result.cards[0]?.id).toBe("bridge-empty");
    expect(
      result.cards[0]?.actions?.some((a) => a.href === "/log?create=1"),
    ).toBe(true);
  });

  it("gates trade CTA to accounts when no portfolio account", () => {
    const result = buildLocalBridgeInsights({
      totalAum: 0,
      dayChangePct: 0,
      btcWeightPct: 0,
      momentumAvg: null,
      positionCount: 0,
      hasPortfolioAccount: false,
    });
    const trade = result.cards[0]?.actions?.find(
      (a) => a.label === "Add portfolio account",
    );
    expect(trade?.href).toBe("/accounts");
  });

  it("summarizes day move when holdings exist", () => {
    const result = buildLocalBridgeInsights({
      totalAum: 250_000,
      dayChangePct: 1.2,
      btcWeightPct: 18,
      momentumAvg: 62,
      positionCount: 8,
    });
    expect(result.headline).toContain("Wealth");
    expect(result.cards.some((c) => c.id === "bridge-day")).toBe(true);
  });

  it("omits the day card when there is no quoted day change", () => {
    const result = buildLocalBridgeInsights({
      totalAum: 3_598,
      dayChangePct: null,
      btcWeightPct: 0,
      momentumAvg: null,
      positionCount: 5,
    });
    expect(result.cards.some((c) => c.id === "bridge-day")).toBe(false);
  });

  it("adds savings vs investing card when household and portfolio coexist", () => {
    const result = buildLocalBridgeInsights({
      totalAum: 250_000,
      dayChangePct: 0.2,
      btcWeightPct: 10,
      momentumAvg: 55,
      positionCount: 4,
      cashPct: 22,
      household: {
        hasHousehold: true,
        envelopeAvailable: 1800,
        cashOnHand: 55_000,
        netCashFlow: 1200,
        rulesHitRatePct: 64,
      },
    });
    expect(result.cards.some((c) => c.id === "family-wealth-balance")).toBe(
      true,
    );
    expect(result.cards.some((c) => c.id === "family-household-cash")).toBe(
      true,
    );
    const cashCard = result.cards.find((c) => c.id === "family-household-cash");
    expect(
      cashCard?.actions?.some(
        (a) =>
          a.kind === "ai_followup" &&
          a.prompt?.includes("household cash position"),
      ),
    ).toBe(true);
  });
});

describe("buildLocalFleetInsights", () => {
  it("handles empty fleet", () => {
    const result = buildLocalFleetInsights({
      positionCount: 0,
      hasPortfolioAccount: true,
    });
    expect(result.cards[0]?.id).toBe("fleet-empty");
    expect(result.cards[0]?.actions?.[0]?.href).toBe("/log?create=1");
  });

  it("routes empty fleet CTA to accounts without portfolio account", () => {
    const result = buildLocalFleetInsights({
      positionCount: 0,
      hasPortfolioAccount: false,
    });
    expect(result.cards[0]?.actions?.[0]?.href).toBe("/accounts");
  });

  it("flags concentration and momentum extremes", () => {
    const result = buildLocalFleetInsights({
      positionCount: 5,
      topSymbol: "MSTR",
      topWeightPct: 28,
      strongestMomentum: { symbol: "RIOT", score: 78 },
      weakestMomentum: { symbol: "MARA", score: 32 },
    });
    expect(result.cards.some((c) => c.id === "fleet-concentration")).toBe(true);
    expect(result.cards.some((c) => c.id === "fleet-strong")).toBe(true);
    expect(result.cards.some((c) => c.id === "fleet-weak")).toBe(true);
  });
});

describe("gateInsightInvestActions", () => {
  it("rewrites bare log create links when portfolio account is missing", () => {
    const gated = gateInsightInvestActions(
      {
        headline: "Test",
        source: "local",
        cards: [
          {
            id: "x",
            tone: "neutral",
            title: "T",
            summary: "S",
            actions: [
              { label: "Log trade", kind: "link", href: "/log?create=1" },
              {
                label: "Scoped",
                kind: "link",
                href: "/log?create=1&accountId=a1",
              },
            ],
          },
        ],
      },
      false,
    );
    expect(gated.cards[0]?.actions?.[0]?.href).toBe("/accounts");
    expect(gated.cards[0]?.actions?.[0]?.label).toBe("Add portfolio account");
    expect(gated.cards[0]?.actions?.[1]?.href).toBe(
      "/log?create=1&accountId=a1",
    );
  });
});

describe("privacyRulesForInsightsScope", () => {
  it("uses family-treasury rules on bridge, not equity-only restrictions", () => {
    const bridge = privacyRulesForInsightsScope("bridge").join("\n");
    expect(bridge).toContain("treasury and household EUR");
    expect(bridge).not.toContain("Never reference Bitcoin");
  });

  it("keeps equity-only privacy rules on fleet", () => {
    const fleet = privacyRulesForInsightsScope("fleet").join("\n");
    expect(fleet).toContain("Never reference Bitcoin");
  });

  it("returns no privacy rules for budget", () => {
    expect(privacyRulesForInsightsScope("budget")).toEqual([]);
  });
});

describe("buildLocalBudgetInsights month labels follow formatLocale", () => {
  const trendRows: BudgetEntryRow[] = [
    { ...budgetRows[0], id: "t1", month: 2, planned: 400, actual: 500 },
    { ...budgetRows[0], id: "t2", month: 3, planned: 400, actual: 300 },
  ];
  const summaryOf = (formatLocale?: string) =>
    JSON.stringify(
      buildLocalBudgetInsights(trendRows, 2025, null, undefined, {
        formatLocale,
      }),
    );

  it("uses German month labels for de-DE", () => {
    const out = summaryOf("de-DE");
    expect(out).toContain("Mär");
    expect(out).not.toContain("Mar");
  });

  it("uses English month labels for en", () => {
    const out = summaryOf("en");
    expect(out).toContain("Mar");
    expect(out).not.toContain("Mär");
  });

  it("falls back without throwing when omitted or unknown", () => {
    expect(() => summaryOf(undefined)).not.toThrow();
    expect(() => summaryOf("xx-invalid-locale-!!")).not.toThrow();
    expect(summaryOf(undefined)).toContain("Mar");
  });
});
