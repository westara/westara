import { describe, expect, it } from "vitest";

import { isArt9ExcludedCategory } from "@/lib/captain/ai/art9-exclusions-shared";
import {
  allocationPriceSwingEur,
  buildOverviewFacts,
  OVERVIEW_CONTRACTS_DUE_DAYS,
  type OverviewContractInput,
  type OverviewFactsInput,
  type OverviewHoldingInput,
  type OverviewSpendBooking,
  overviewScopeKey,
  toOverviewSpendBookings,
} from "@/lib/captain/ai/overview-insights-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

// Synthetic household: Mara (owner) + Tom. Invented round amounts only.
const MARA = "00000000-0000-4000-8000-00000000000a";
const TOM = "00000000-0000-4000-8000-00000000000b";

let rowSeq = 0;
function row(
  category: string,
  planned: number,
  actual: number,
  options: { userId?: string; year?: number; month?: number } = {},
): BudgetEntryRow {
  rowSeq += 1;
  return {
    id: `row-${rowSeq}`,
    year: options.year ?? 2026,
    month: options.month ?? 9,
    category,
    flow: "expense",
    entryKind: "variable",
    recurrence: null,
    planned,
    actual,
    variance: actual - planned,
    notes: null,
    userId: options.userId ?? MARA,
  };
}

function input(
  overrides: Partial<OverviewFactsInput> = {},
): OverviewFactsInput {
  return {
    personFilter: { kind: "all" },
    today: { year: 2026, month: 10 },
    availableAnchors: ["allocation", "cashflow", "contracts"],
    budgetRows: [],
    scopeUserIds: [MARA, TOM],
    contractsEnabled: true,
    contracts: [],
    holdings: [],
    ...overrides,
  };
}

const streaming = (
  lastSeenBase: number,
  extra: Partial<OverviewContractInput> = {},
): OverviewContractInput => ({
  kind: "streaming",
  category: "Subscriptions",
  status: "active",
  cadence: "monthly",
  lastSeenBase,
  userId: MARA,
  ...extra,
});

const holdings = (...values: number[]): OverviewHoldingInput[] =>
  values.map((value, index) => ({
    kind: "holding",
    value,
    name: `Holding ${index + 1}`,
  }));

/** A 30-day euro swing that clears the floor and leads the next name. */
function swingHoldings(): OverviewHoldingInput[] {
  return [
    {
      kind: "holding",
      value: 10_000,
      name: "Holding 1",
      change30dPct: -20,
      href: "/fleet?highlight=H1",
    },
    {
      kind: "holding",
      value: 4_000,
      name: "Holding 2",
      change30dPct: -2,
    },
  ];
}

describe("buildOverviewFacts · category_over_plan", () => {
  it("needs at least 50 € and 2 % over plan", () => {
    expect(
      buildOverviewFacts(input({ budgetRows: [row("Groceries", 1000, 1049)] })),
    ).toEqual([]);
    expect(
      buildOverviewFacts(input({ budgetRows: [row("Groceries", 2000, 2039)] })),
    ).toEqual([]);
    const facts = buildOverviewFacts(
      input({ budgetRows: [row("Groceries", 2000, 2060)] }),
    );
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({
      kind: "category_over_plan",
      values: { amount: 60 },
      labels: { categoryKey: "groceries" },
      period: { year: 2026, month: 9 },
      anchor: "cashflow",
    });
    expect(facts[0]?.href).toContain("/budget/spend");
  });

  it("uses the last closed month only", () => {
    const facts = buildOverviewFacts(
      input({
        budgetRows: [
          row("Groceries", 200, 400, { month: 10 }),
          row("Restaurants", 100, 150, { month: 9 }),
        ],
      }),
    );
    expect(facts).toHaveLength(1);
    expect(facts[0]?.labels.categoryKey).toBe("restaurants");
  });

  it("wraps January to December of the previous year", () => {
    const facts = buildOverviewFacts(
      input({
        today: { year: 2027, month: 1 },
        budgetRows: [row("Groceries", 200, 300, { year: 2026, month: 12 })],
      }),
    );
    expect(facts[0]?.period).toEqual({ year: 2026, month: 12 });
  });

  it("never picks Art. 9 categories, even when furthest over plan", () => {
    const facts = buildOverviewFacts(
      input({
        budgetRows: [
          row("Health & Medical", 100, 900),
          row("Donations", 100, 800),
          row("Arztpraxis", 100, 700),
          row("Psychotherapie", 100, 650),
          row("IG Metall", 100, 600),
          row("Iglesia", 100, 550),
          row("Pride Week", 100, 500),
          row("Groceries", 2000, 2120),
        ],
      }),
    );
    expect(facts).toHaveLength(1);
    expect(facts[0]?.labels.categoryKey).toBe("groceries");
    expect(isArt9ExcludedCategory("Arztpraxis")).toBe(true);
    expect(isArt9ExcludedCategory("Kirchensteuer")).toBe(true);
    expect(isArt9ExcludedCategory("Groceries")).toBe(false);
  });

  it("keeps an allowed custom label for the template only", () => {
    const facts = buildOverviewFacts(
      input({ budgetRows: [row("Hobbyraum", 100, 200)] }),
    );
    expect(facts[0]?.labels).toEqual({ customCategory: "Hobbyraum" });
  });

  it("Me ignores Tom's rows; All sums both", () => {
    const rows = [
      row("Groceries", 200, 200, { userId: MARA }),
      row("Groceries", 200, 300, { userId: TOM }),
    ];
    const me = buildOverviewFacts(
      input({
        personFilter: { kind: "me" },
        scopeUserIds: [MARA],
        budgetRows: rows,
      }),
    );
    expect(me).toEqual([]);
    const all = buildOverviewFacts(input({ budgetRows: rows }));
    expect(all[0]?.values.amount).toBe(100);
  });
});

describe("buildOverviewFacts · subscriptions_yearly", () => {
  it("sums every active Subscriptions contract per year", () => {
    const facts = buildOverviewFacts(
      input({
        contracts: [
          streaming(10, { kind: null }),
          streaming(20, { kind: "telecom", userId: TOM }),
        ],
      }),
    );
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({
      kind: "subscriptions_yearly",
      values: { amount: 360 },
      anchor: "contracts",
    });
  });

  it("leaves out other categories and inactive subscriptions", () => {
    const facts = buildOverviewFacts(
      input({
        contracts: [
          streaming(50, { category: "Insurance", kind: "insurance" }),
          streaming(50, { category: "Debt Repayment", kind: "loan" }),
          streaming(50, { category: "Rent", kind: "rent" }),
          streaming(50, { category: "Utilities", kind: "utility" }),
          streaming(50, { status: "ended" }),
          streaming(50, { status: "suggested" }),
        ],
      }),
    );
    expect(facts).toEqual([]);
  });

  it("needs the contracts gate", () => {
    expect(
      buildOverviewFacts(
        input({ contractsEnabled: false, contracts: [streaming(10)] }),
      ),
    ).toEqual([]);
  });

  it("Me ignores Tom's contracts", () => {
    const facts = buildOverviewFacts(
      input({
        personFilter: { kind: "me" },
        scopeUserIds: [MARA],
        contracts: [streaming(10, { userId: TOM })],
      }),
    );
    expect(facts).toEqual([]);
  });
});

describe("allocationPriceSwingEur", () => {
  it("converts today's value and the 30-day price percent into euros", () => {
    // 131.801 € after a −9,4 % price move → about −13.674,72 €.
    expect(allocationPriceSwingEur(131_801, -9.4)).toBe(-13674.72);
    expect(allocationPriceSwingEur(1000, -100)).toBeNull();
    expect(allocationPriceSwingEur(1000, 0)).toBeNull();
    expect(allocationPriceSwingEur(0, -10)).toBeNull();
  });
});

describe("buildOverviewFacts · price_move_30d", () => {
  const day = "2026-10-26";

  it("needs a euro swing at least twice the next name, and at least 100", () => {
    expect(
      buildOverviewFacts(
        input({
          todayIso: day,
          holdings: [
            {
              kind: "holding",
              value: 10_000,
              name: "Bitcoin",
              change30dPct: -9.4,
            },
          ],
        }),
      ),
    ).toEqual([]);
    // Close percents on similar values: the column already shows both.
    expect(
      buildOverviewFacts(
        input({
          todayIso: day,
          holdings: [
            {
              kind: "holding",
              value: 10_000,
              name: "Bitcoin",
              change30dPct: -10,
            },
            {
              kind: "holding",
              value: 10_000,
              name: "Amazon",
              change30dPct: -9,
            },
          ],
        }),
      ),
    ).toEqual([]);
    // Weight alone, with no 30-day column, is not a fact.
    expect(
      buildOverviewFacts(
        input({ todayIso: day, holdings: holdings(600, 400) }),
      ),
    ).toEqual([]);
  });

  it("names the euro swing, not the steeper percent", () => {
    const facts = buildOverviewFacts(
      input({
        todayIso: day,
        holdings: [
          {
            kind: "btc",
            value: 131_801,
            name: "Bitcoin",
            change30dPct: -9.4,
            href: "/fleet?view=btc",
          },
          {
            kind: "holding",
            value: 14_967,
            name: "Strategy",
            symbol: "MSTR",
            change30dPct: -14.5,
            href: "/fleet?highlight=MSTR",
          },
          {
            kind: "cash",
            value: 20_000,
            change30dPct: -50,
          },
          {
            kind: "other",
            value: 65_000,
            otherCount: 7,
            change30dPct: -40,
          },
        ],
      }),
    );
    expect(facts[0]).toMatchObject({
      kind: "price_move_30d",
      values: { amount: -13674.72 },
      labels: { positionName: "Bitcoin" },
      href: "/fleet?view=btc",
      anchor: "allocation",
    });
  });

  it("uses the ticker when the legend name is blank and links the position", () => {
    const facts = buildOverviewFacts(
      input({
        todayIso: day,
        holdings: [
          {
            kind: "holding",
            value: 10_000,
            name: "  ",
            symbol: "TSLA",
            change30dPct: -20,
            href: "/fleet?highlight=TSLA",
          },
          {
            kind: "holding",
            value: 4_000,
            name: "Amazon",
            change30dPct: -2,
          },
        ],
      }),
    );
    expect(facts[0]?.labels.positionName).toBe("TSLA");
    expect(facts[0]?.href).toBe("/fleet?highlight=TSLA");
  });

  it("keeps the id while the euros tick, and changes it with the name, sign, or week", () => {
    const book: { todayIso: string; holdings: OverviewHoldingInput[] } = {
      todayIso: day,
      holdings: [
        {
          kind: "holding",
          value: 10_000,
          name: "Bitcoin",
          change30dPct: -20,
        },
        {
          kind: "holding",
          value: 4_000,
          name: "Amazon",
          change30dPct: -2,
        },
      ],
    };
    const base = buildOverviewFacts(input(book));
    const ticked = buildOverviewFacts(
      input({
        ...book,
        holdings: [
          { ...book.holdings[0], change30dPct: -19 },
          book.holdings[1],
        ],
      }),
    );
    expect(ticked[0]?.id).toBe(base[0]?.id);
    expect(ticked[0]?.values.amount).not.toBe(base[0]?.values.amount);
    const flipped = buildOverviewFacts(
      input({
        ...book,
        holdings: [
          { ...book.holdings[0], change30dPct: 20 },
          { ...book.holdings[1], change30dPct: 2 },
        ],
      }),
    );
    expect(flipped[0]?.id).not.toBe(base[0]?.id);
    const nextWeek = buildOverviewFacts(
      input({ ...book, todayIso: "2026-11-02" }),
    );
    expect(nextWeek[0]?.id).not.toBe(base[0]?.id);
  });
});

const TODAY = "2026-10-26";

function booking(
  date: string,
  amount: number,
  category = "Groceries",
  userId = MARA,
): OverviewSpendBooking {
  return { date, amount, category, userId };
}

describe("toOverviewSpendBookings", () => {
  it("keeps two weeks of expenses and drops payee-only fields by shape", () => {
    const rows = toOverviewSpendBookings(
      [
        {
          date: "2026-10-10",
          amount: 40,
          flow: "expense",
          category: "Groceries",
          userId: MARA,
        },
        {
          date: "2026-10-20",
          amount: -25,
          flow: "expense",
          category: "Restaurants",
          userId: MARA,
        },
        {
          date: "2026-10-22",
          amount: 80,
          flow: "income",
          category: "Salary — Full-time",
          userId: MARA,
        },
      ],
      TODAY,
    );
    expect(rows).toEqual([
      {
        date: "2026-10-20",
        amount: 25,
        category: "Restaurants",
        userId: MARA,
      },
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/payee|REWE|Netflix/i);
  });
});

describe("buildOverviewFacts · week_spend_composition", () => {
  const quietWeek = () =>
    input({
      todayIso: TODAY,
      spendBookings: [
        booking("2026-10-15", 1200, "Rent"),
        booking("2026-10-16", 80, "Groceries"),
        booking("2026-10-22", 90, "Groceries"),
      ],
    });

  it("states the WoW delta by the category euro change, not a booking count", () => {
    const facts = buildOverviewFacts(quietWeek());
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({
      kind: "week_spend_composition",
      values: { pct: -93, move: -1200 },
      labels: { categoryKey: "rent" },
      anchor: "cashflow",
    });
    expect(facts[0]?.values).not.toHaveProperty("move2");
    expect(facts[0]?.href).toContain("category=Rent");
    expect(facts[0]?.href).toContain("/budget/spend");
    expect(facts[0]?.href).not.toMatch(/kuendigen|cancel/i);
    expect(JSON.stringify(facts[0])).not.toMatch(/REWE|payee|Netflix/i);
  });

  it("names a second category when its euro change is also large", () => {
    const facts = buildOverviewFacts(
      input({
        todayIso: TODAY,
        spendBookings: [
          booking("2026-10-15", 1200, "Rent"),
          booking("2026-10-16", 80, "Groceries"),
          booking("2026-10-22", 400, "Restaurants"),
        ],
      }),
    );
    expect(facts[0]).toMatchObject({
      values: { pct: -68.7, move: -1200, move2: 400 },
      labels: { categoryKey: "rent", categoryKey2: "restaurants" },
    });
  });

  it("skips a move that no category can account for", () => {
    expect(
      buildOverviewFacts(
        input({
          todayIso: TODAY,
          spendBookings: [
            booking("2026-10-15", 40, "Groceries"),
            booking("2026-10-15", 40, "Transport"),
            booking("2026-10-16", 40, "Restaurants"),
            booking("2026-10-22", 30, "Groceries"),
          ],
        }),
      ),
    ).toEqual([]);
  });

  it("skips an empty week, a missing baseline, a tiny move, and an unchanged set", () => {
    expect(
      buildOverviewFacts(
        input({
          todayIso: TODAY,
          spendBookings: [booking("2026-10-15", 400, "Rent")],
        }),
      ),
    ).toEqual([]);
    expect(
      buildOverviewFacts(
        input({
          todayIso: TODAY,
          spendBookings: [booking("2026-10-22", 400, "Rent")],
        }),
      ),
    ).toEqual([]);
    expect(
      buildOverviewFacts(
        input({
          todayIso: TODAY,
          spendBookings: [
            booking("2026-10-15", 100),
            booking("2026-10-22", 120),
          ],
        }),
      ),
    ).toEqual([]);
    expect(
      buildOverviewFacts(
        input({
          todayIso: TODAY,
          spendBookings: [
            booking("2026-10-15", 200),
            booking("2026-10-22", 200),
          ],
        }),
      ),
    ).toEqual([]);
  });

  it("skips Art. 9 categories, transfers, and savings", () => {
    expect(
      buildOverviewFacts(
        input({
          todayIso: TODAY,
          spendBookings: [
            booking("2026-10-15", 900, "Health & Medical"),
            booking("2026-10-22", 40, "Health & Medical"),
            booking("2026-10-14", 800, "Account transfer"),
            booking("2026-10-21", 30, "Savings"),
          ],
        }),
      ),
    ).toEqual([]);
  });

  it("Me ignores Tom's bookings", () => {
    const facts = buildOverviewFacts(
      input({
        todayIso: TODAY,
        personFilter: { kind: "me" },
        scopeUserIds: [MARA],
        spendBookings: [
          booking("2026-10-15", 1200, "Rent", TOM),
          booking("2026-10-22", 90, "Groceries", TOM),
        ],
      }),
    );
    expect(facts).toEqual([]);
  });
});

describe("buildOverviewFacts · category_pace_soft_cap", () => {
  it("compares rolling-week spend with the month envelope", () => {
    const facts = buildOverviewFacts(
      input({
        todayIso: TODAY,
        budgetRows: [row("Groceries", 3100, 0, { month: 10 })],
        spendBookings: [booking("2026-10-22", 800)],
      }),
    );
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({
      kind: "category_pace_soft_cap",
      values: { amount: 100 },
      labels: { categoryKey: "groceries" },
      period: { year: 2026, month: 10 },
      anchor: "cashflow",
    });
    expect(facts[0]?.href).toContain("/budget/spend");
    expect(facts[0]?.href).toContain("category=");
  });

  it("uses the current month plan, not the closed month, and skips Art. 9 and custom labels", () => {
    expect(
      buildOverviewFacts(
        input({
          todayIso: TODAY,
          budgetRows: [row("Groceries", 3100, 0, { month: 9 })],
          spendBookings: [booking("2026-10-22", 800)],
        }),
      ),
    ).toEqual([]);
    const facts = buildOverviewFacts(
      input({
        todayIso: TODAY,
        budgetRows: [
          row("Health & Medical", 100, 0, { month: 10 }),
          row("Hobbyraum", 100, 0, { month: 10 }),
          row("Groceries", 3100, 0, { month: 10 }),
        ],
        spendBookings: [
          booking("2026-10-22", 900, "Health & Medical"),
          booking("2026-10-22", 900, "Hobbyraum"),
          booking("2026-10-22", 800, "Groceries"),
        ],
      }),
    );
    expect(facts).toHaveLength(1);
    expect(facts[0]?.labels).toEqual({ categoryKey: "groceries" });
  });

  it("needs 50 and 2 % over the weekly envelope", () => {
    expect(
      buildOverviewFacts(
        input({
          todayIso: TODAY,
          budgetRows: [row("Groceries", 3100, 0, { month: 10 })],
          spendBookings: [booking("2026-10-22", 720)],
        }),
      ),
    ).toEqual([]);
  });
});

describe("buildOverviewFacts · contracts_due_cluster", () => {
  it("sums active €/month and counts dues inside 14 days", () => {
    const facts = buildOverviewFacts(
      input({
        todayIso: TODAY,
        contracts: [
          streaming(10, { nextDueIso: "2026-10-28" }),
          streaming(20, {
            kind: "insurance",
            userId: TOM,
            nextDueIso: "2026-11-09",
          }),
          streaming(40, { kind: "loan", nextDueIso: "2026-11-20" }),
        ],
      }),
    );
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({
      kind: "contracts_due_cluster",
      values: { amount: 70, due: 2, days: OVERVIEW_CONTRACTS_DUE_DAYS },
      labels: {},
      anchor: "contracts",
    });
    expect(facts[0]?.href).toBe("/budget/contracts");
    expect(facts[0]?.href).not.toMatch(/kuendigen|cancel/i);
  });

  it("includes insurance and loan without an audit sentence", () => {
    const facts = buildOverviewFacts(
      input({
        todayIso: TODAY,
        contracts: [
          streaming(30, { kind: "insurance", nextDueIso: "2026-10-30" }),
        ],
      }),
    );
    expect(facts[0]?.values).toEqual({
      amount: 30,
      due: 1,
      days: 14,
    });
    expect(JSON.stringify(facts[0])).not.toMatch(/audit|kündig|cancel/i);
  });

  it("skips zero contracts, no dues in the window, and the contracts gate", () => {
    expect(
      buildOverviewFacts(input({ todayIso: TODAY, contracts: [] })),
    ).toEqual([]);
    const outside = buildOverviewFacts(
      input({
        todayIso: TODAY,
        contracts: [
          streaming(30, {
            category: "Insurance",
            kind: "insurance",
            nextDueIso: "2026-11-20",
          }),
        ],
      }),
    );
    expect(outside.map((fact) => fact.kind)).not.toContain(
      "contracts_due_cluster",
    );
    expect(outside).toEqual([]);
    const fallback = buildOverviewFacts(
      input({
        todayIso: TODAY,
        contracts: [streaming(30, { nextDueIso: "2026-11-20" })],
      }),
    );
    expect(fallback.map((fact) => fact.kind)).toEqual(["subscriptions_yearly"]);
    expect(
      buildOverviewFacts(
        input({
          todayIso: TODAY,
          contractsEnabled: false,
          contracts: [streaming(30, { nextDueIso: "2026-10-28" })],
        }),
      ),
    ).toEqual([]);
    expect(
      buildOverviewFacts(
        input({
          todayIso: TODAY,
          contracts: [
            streaming(30, { status: "ended", nextDueIso: "2026-10-28" }),
          ],
        }),
      ),
    ).toEqual([]);
  });
});

describe("buildOverviewFacts · habit slot order", () => {
  it("prefers the new fact in each slot and still caps at three", () => {
    const facts = buildOverviewFacts(
      input({
        todayIso: TODAY,
        budgetRows: [
          row("Groceries", 200, 250, { month: 9 }),
          row("Groceries", 3100, 0, { month: 10 }),
        ],
        spendBookings: [
          booking("2026-10-15", 1200, "Rent"),
          booking("2026-10-22", 90, "Groceries"),
          booking("2026-10-23", 800, "Groceries"),
        ],
        contracts: [
          streaming(10),
          streaming(20, { kind: "insurance", nextDueIso: "2026-10-30" }),
        ],
        holdings: holdings(700, 300),
      }),
    );
    expect(facts.map((fact) => fact.kind)).toEqual([
      "week_spend_composition",
      "category_pace_soft_cap",
      "contracts_due_cluster",
    ]);
  });

  it("falls back to the original three when the new facts do not qualify", () => {
    const facts = buildOverviewFacts(
      input({
        todayIso: TODAY,
        budgetRows: [row("Groceries", 200, 250)],
        contracts: [streaming(10, { nextDueIso: "2026-12-01" })],
        holdings: swingHoldings(),
      }),
    );
    expect(facts.map((fact) => fact.kind)).toEqual([
      "category_over_plan",
      "subscriptions_yearly",
      "price_move_30d",
    ]);
  });
});

describe("buildOverviewFacts · order, ids, anchors", () => {
  const all = () =>
    input({
      budgetRows: [row("Groceries", 200, 250)],
      contracts: [streaming(10)],
      todayIso: TODAY,
      holdings: swingHoldings(),
    });

  it("returns at most three facts in the fixed order", () => {
    const facts = buildOverviewFacts(all());
    expect(facts.map((fact) => fact.kind)).toEqual([
      "category_over_plan",
      "subscriptions_yearly",
      "price_move_30d",
    ]);
  });

  it("only builds facts for anchors on the page", () => {
    const facts = buildOverviewFacts({
      ...all(),
      availableAnchors: ["allocation"],
    });
    expect(facts.map((fact) => fact.kind)).toEqual(["price_move_30d"]);
  });

  it("keeps the id while the number holds and changes it with the number", () => {
    const a = buildOverviewFacts(all());
    const b = buildOverviewFacts(all());
    expect(a.map((fact) => fact.id)).toEqual(b.map((fact) => fact.id));
    const changed = buildOverviewFacts({
      ...all(),
      budgetRows: [row("Groceries", 200, 260)],
    });
    expect(changed[0]?.id).not.toBe(a[0]?.id);
    expect(changed[1]?.id).toBe(a[1]?.id);
    for (const fact of a) expect(fact.id).toMatch(/^[a-z_]{3}-[0-9a-f]{8}$/);
  });

  it("scopes ids and links to the view", () => {
    const person = { kind: "person", userId: TOM } as const;
    const facts = buildOverviewFacts({
      ...all(),
      personFilter: person,
      scopeUserIds: [TOM],
      budgetRows: [row("Groceries", 200, 250, { userId: TOM })],
      contracts: [streaming(10, { userId: TOM })],
    });
    expect(overviewScopeKey(person)).toBe(`person:${TOM}`);
    for (const fact of facts) {
      expect(fact.scopeKey).toBe(`person:${TOM}`);
      expect(fact.href).toContain("person=");
    }
    const allIds = buildOverviewFacts(all()).map((fact) => fact.id);
    expect(facts[2]?.id).not.toBe(allIds[2]);
  });
});
