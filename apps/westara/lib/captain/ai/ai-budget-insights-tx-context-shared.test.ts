import { describe, expect, it } from "vitest";
import {
  aggregateTopPayeesForInsights,
  buildBudgetTransactionInsightsBlock,
  findUnusualExpensesForInsights,
} from "@/lib/captain/ai/ai-budget-insights-tx-context-shared";
import { buildArt9XaiOutboundForInsights } from "@/lib/captain/ai/art9-xai-outbound-shared";

const sample = [
  {
    date: "2026-03-01",
    payee: "REWE",
    amount: 40,
    flow: "expense" as const,
    category: "Groceries",
  },
  {
    date: "2026-03-05",
    payee: "REWE",
    amount: 45,
    flow: "expense" as const,
    category: "Groceries",
  },
  {
    date: "2026-03-08",
    payee: "REWE",
    amount: 50,
    flow: "expense" as const,
    category: "Groceries",
  },
  {
    date: "2026-03-10",
    payee: "REWE",
    amount: 180,
    flow: "expense" as const,
    category: "Groceries",
  },
  {
    date: "2026-03-12",
    payee: "ACME GmbH",
    amount: 4200,
    flow: "income" as const,
    category: "Salary",
  },
  {
    date: "2026-03-15",
    payee: "IKEA",
    amount: 450,
    flow: "expense" as const,
    category: "Home & Repairs",
  },
];

describe("aggregateTopPayeesForInsights", () => {
  it("sums by payee+category+flow and ranks by total", () => {
    const top = aggregateTopPayeesForInsights(sample, 5);
    expect(top[0]?.payee).toBe("Acme");
    expect(top[0]?.total).toBe(4200);
    const rewe = top.find((p) => p.payee === "REWE");
    expect(rewe?.count).toBe(4);
    expect(rewe?.total).toBe(315);
  });

  it("clusters Girocard slips of the same merchant", () => {
    const top = aggregateTopPayeesForInsights(
      [
        {
          date: "2026-02-17",
          payee: "REWE SAGT DANKE. 40000001/Musterweg\nKartenzahlung",
          amount: 12,
          flow: "expense",
          category: "Groceries",
        },
        {
          date: "2026-02-18",
          payee: "REWE SAGT DANKE. 44400003/Louis-Appi/Fra\nKartenzahlung",
          amount: 18,
          flow: "expense",
          category: "Groceries",
        },
      ],
      3,
    );
    expect(top).toHaveLength(1);
    expect(top[0]?.payee).toBe("REWE Sagt Danke");
    expect(top[0]?.count).toBe(2);
    expect(top[0]?.total).toBe(30);
  });
});

describe("findUnusualExpensesForInsights", () => {
  it("flags expenses well above category median", () => {
    const unusual = findUnusualExpensesForInsights(sample, {
      medianMultiple: 2,
      limit: 5,
    });
    const bigRewe = unusual.find((u) => u.payee === "REWE" && u.amount === 180);
    expect(bigRewe).toBeDefined();
    expect(bigRewe?.vsMedian).toBeGreaterThanOrEqual(2);
  });

  it("flags large absolute expense with thin category sample", () => {
    const unusual = findUnusualExpensesForInsights(sample, {
      absoluteFloor: 200,
      limit: 5,
    });
    expect(unusual.some((u) => u.payee === "IKEA")).toBe(true);
  });
});

describe("buildBudgetTransactionInsightsBlock", () => {
  it("includes payees, unusual lines, and focus category", () => {
    const block = buildBudgetTransactionInsightsBlock(sample, {
      focusCategory: "Groceries",
      locale: "en",
    });
    expect(block).toContain("FOCUS CATEGORY: Groceries");
    expect(block).toContain("REWE");
    expect(block).not.toContain("ACME GmbH");
    expect(block).toContain("TRANSACTIONS");
  });

  it("writes German labels when locale is de", () => {
    const block = buildBudgetTransactionInsightsBlock(sample, {
      locale: "de",
    });
    expect(block).toContain("TRANSAKTIONEN");
    expect(block).toContain("TOP ZAHLUNGSEMPFÄNGER");
  });

  it("drops Art. 9 matcher hits from automatic xAI tx payload", () => {
    const txs = [
      ...sample,
      {
        date: "2026-03-20",
        payee: "Arztpraxis Nord",
        amount: 95,
        flow: "expense" as const,
        category: "Health & Medical",
      },
      {
        date: "2026-03-21",
        payee: "TK Maxx",
        amount: 42,
        flow: "expense" as const,
        category: "Shopping",
      },
    ];
    const block = buildBudgetTransactionInsightsBlock(txs, {
      locale: "de",
      xaiArt9: buildArt9XaiOutboundForInsights("de", {}),
    });
    expect(block).not.toContain("Arztpraxis");
    expect(block).not.toContain("Health & Medical");
    expect(block).toContain("TK Maxx");
    expect(block).toContain("REWE");
  });

  it("labels sample sums when isSample (year newest-N page)", () => {
    const block = buildBudgetTransactionInsightsBlock(sample, {
      locale: "en",
      isSample: true,
      sampleCap: 200,
    });
    expect(block).toContain("sample:");
    expect(block).toContain("Sample expense total");
    expect(block).toContain("TOP PAYEES (sample only)");
    expect(block).not.toMatch(/^- Expense total:/m);
  });
});

describe("IBAN redaction in insight payees", () => {
  const ibanTxs = [
    {
      date: "2026-03-02",
      payee: "DE89370400440532013000",
      amount: 900,
      flow: "expense" as const,
      category: "Rent",
    },
    {
      date: "2026-03-03",
      payee: "Miete DE89 3704 0044 0532 0130 00",
      amount: 60,
      flow: "expense" as const,
      category: "Rent",
    },
  ];

  it("never puts a bare or spaced IBAN payee into the Grok block", () => {
    const block = buildBudgetTransactionInsightsBlock(ibanTxs, {
      locale: "en",
    });
    expect(block).not.toMatch(/DE89\s?3704/);
    expect(block).not.toContain("0532013000");
    for (const p of aggregateTopPayeesForInsights(ibanTxs)) {
      expect(p.payee).not.toMatch(/DE89\s?3704/);
    }
  });
});
