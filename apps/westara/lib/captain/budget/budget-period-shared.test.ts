import { describe, expect, it } from "vitest";
import {
  BUDGET_SPEND_MONTH_ALL,
  budgetPeriodHref,
  budgetSpendBookingHref,
  budgetSpendHref,
  budgetSpendHrefWithInboxSearch,
  budgetSpendHrefWithoutAccountId,
  budgetSpendMissingPeriodHref,
  budgetSpendOpenHref,
  clampBudgetPeriodToData,
  clampBudgetSpendPeriodToData,
  currentBudgetCalendarPeriod,
  isBudgetSpendCreateOpen,
  listBudgetSpendMonthsForYear,
  parseBudgetPeriodFromIsoDate,
  parseBudgetPeriodFromParams,
  parseBudgetSpendMonth,
  resolveBudgetCategoryFilter,
  resolveBudgetSpendFlowFilter,
  resolveBudgetSpendPeriod,
  stripBudgetSpendCreateParam,
} from "@/lib/captain/budget/budget-period-shared";

describe("parseBudgetPeriodFromIsoDate", () => {
  it("parses a booking date into year and month", () => {
    expect(parseBudgetPeriodFromIsoDate("2026-08-21")).toEqual({
      year: 2026,
      month: 8,
    });
  });

  it("rejects out-of-range months", () => {
    expect(parseBudgetPeriodFromIsoDate("2026-13-01")).toBeNull();
    expect(parseBudgetPeriodFromIsoDate("")).toBeNull();
  });
});

describe("parseBudgetPeriodFromParams", () => {
  const fallback = { year: 2026, month: 7 };

  it("returns fallback when params missing", () => {
    expect(parseBudgetPeriodFromParams({}, fallback)).toEqual(fallback);
  });

  it("parses valid year and month", () => {
    expect(
      parseBudgetPeriodFromParams({ year: "2025", month: "3" }, fallback),
    ).toEqual({ year: 2025, month: 3 });
  });

  it("rejects invalid month but keeps valid year", () => {
    expect(
      parseBudgetPeriodFromParams({ year: "2025", month: "13" }, fallback),
    ).toEqual({ year: 2025, month: 7 });
  });
});

describe("budgetPeriodHref", () => {
  it("builds spend link with query", () => {
    expect(budgetPeriodHref("/budget/spend", 2025, 12)).toBe(
      "/budget/spend?year=2025&month=12",
    );
  });
});

describe("budgetSpendHref", () => {
  it("includes category when set", () => {
    expect(budgetSpendHref(2026, 6, "Groceries")).toBe(
      "/budget/spend?year=2026&month=6&category=Groceries",
    );
  });

  it("omits category when cleared", () => {
    expect(budgetSpendHref(2026, 6, null)).toBe(
      "/budget/spend?year=2026&month=6",
    );
  });

  it("encodes year-All as month=all", () => {
    expect(budgetSpendHref(2026, BUDGET_SPEND_MONTH_ALL)).toBe(
      "/budget/spend?year=2026&month=all",
    );
  });

  it("includes income or expense flow when set", () => {
    expect(budgetSpendHref(2026, 6, "Other", "income")).toBe(
      "/budget/spend?year=2026&month=6&category=Other&flow=income",
    );
    expect(budgetSpendHref(2026, 6, "Other", "all")).toBe(
      "/budget/spend?year=2026&month=6&category=Other",
    );
  });

  it("keeps Me / person on month and year-All links", () => {
    expect(budgetSpendHref(2026, 6, null, null, "me")).toBe(
      "/budget/spend?year=2026&month=6&person=me",
    );
    expect(
      budgetSpendHref(2026, BUDGET_SPEND_MONTH_ALL, "Rent", "expense", "me"),
    ).toBe(
      "/budget/spend?year=2026&month=all&category=Rent&flow=expense&person=me",
    );
    expect(budgetSpendHref(2026, 6, null, null, "all")).toBe(
      "/budget/spend?year=2026&month=6",
    );
  });

  it("keeps a valid accountId and drops junk", () => {
    expect(
      budgetSpendHref(
        2026,
        BUDGET_SPEND_MONTH_ALL,
        null,
        null,
        null,
        "550e8400-e29b-41d4-a716-446655440000",
      ),
    ).toBe(
      "/budget/spend?year=2026&month=all&accountId=550e8400-e29b-41d4-a716-446655440000",
    );
    expect(budgetSpendHref(2026, 6, null, null, null, "cash-1")).toBe(
      "/budget/spend?year=2026&month=6",
    );
  });
});

describe("budgetSpendHrefWithInboxSearch", () => {
  it("keeps a normalized search on a spend href", () => {
    expect(
      budgetSpendHrefWithInboxSearch(
        "/budget/spend?year=2026&month=all",
        "  Typora ",
      ),
    ).toBe("/budget/spend?year=2026&month=all&search=typora");
    expect(
      budgetSpendHrefWithInboxSearch(
        "/budget/spend?year=2026&month=all&search=typora",
        "   ",
      ),
    ).toBe("/budget/spend?year=2026&month=all");
  });
});

describe("budgetSpendHrefWithoutAccountId", () => {
  it("strips accountId and keeps year/month/person", () => {
    expect(
      budgetSpendHrefWithoutAccountId({
        year: "2026",
        month: "all",
        accountId: "550e8400-e29b-41d4-a716-446655440000",
        person: "me",
      }),
    ).toBe("/budget/spend?year=2026&month=all&person=me");
  });

  it("does not leave household Actuals under a leftover account query", () => {
    expect(
      budgetSpendHrefWithoutAccountId({
        accountId: "550e8400-e29b-41d4-a716-446655440000",
      }),
    ).toBe("/budget/spend");
    expect(
      budgetSpendHrefWithoutAccountId({
        year: "2026",
        month: "all",
        accountId: "not-a-uuid",
      }),
    ).toBe("/budget/spend?year=2026&month=all");
  });
});

describe("resolveBudgetSpendFlowFilter", () => {
  it("accepts income and expense and defaults to all", () => {
    expect(resolveBudgetSpendFlowFilter("income")).toBe("income");
    expect(resolveBudgetSpendFlowFilter("expense")).toBe("expense");
    expect(resolveBudgetSpendFlowFilter("all")).toBe("all");
    expect(resolveBudgetSpendFlowFilter(null)).toBe("all");
  });
});

describe("parseBudgetSpendMonth", () => {
  it("parses all and numeric months", () => {
    expect(parseBudgetSpendMonth("all")).toBe("all");
    expect(parseBudgetSpendMonth("ALL")).toBe("all");
    expect(parseBudgetSpendMonth("7")).toBe(7);
    expect(parseBudgetSpendMonth("13")).toBeNull();
  });
});

describe("resolveBudgetCategoryFilter", () => {
  const rows = [{ category: "Groceries" }, { category: "Rent" }];

  it("returns null for empty param", () => {
    expect(resolveBudgetCategoryFilter(null, rows)).toBeNull();
  });

  it("accepts category present in rows", () => {
    expect(resolveBudgetCategoryFilter("Groceries", rows)).toBe("Groceries");
  });

  it("accepts known category without rows", () => {
    expect(resolveBudgetCategoryFilter("Salary — Full-time", [])).toBe(
      "Salary — Full-time",
    );
  });

  it("rejects unknown category", () => {
    expect(resolveBudgetCategoryFilter("Mystery spend", rows)).toBeNull();
  });

  it("accepts household custom category without rows", () => {
    expect(
      resolveBudgetCategoryFilter(
        "Cafés",
        [],
        [
          {
            label: "Cafés",
            flow: "expense",
            defaultKind: "variable",
            defaultRecurrence: "monthly",
          },
        ],
      ),
    ).toBe("Cafés");
  });
});

describe("clampBudgetPeriodToData", () => {
  const rows = [
    { year: 2025, month: 1 },
    { year: 2025, month: 12 },
    { year: 2026, month: 6 },
  ];

  it("keeps period when data exists", () => {
    expect(clampBudgetPeriodToData({ year: 2025, month: 12 }, rows)).toEqual({
      year: 2025,
      month: 12,
    });
  });

  it("falls back to latest month when missing", () => {
    expect(clampBudgetPeriodToData({ year: 2024, month: 1 }, rows)).toEqual({
      year: 2026,
      month: 6,
    });
  });
});

describe("resolveBudgetSpendPeriod", () => {
  const rows = [
    { year: 2025, month: 12 },
    { year: 2026, month: 6 },
  ];
  const now = new Date(2026, 6, 13);

  it("opens on the live calendar month when params are missing", () => {
    expect(resolveBudgetSpendPeriod({}, rows, now)).toEqual({
      year: 2026,
      month: 7,
    });
  });

  it("honors explicit year and month", () => {
    expect(
      resolveBudgetSpendPeriod({ year: "2025", month: "12" }, rows, now),
    ).toEqual({ year: 2025, month: 12 });
  });

  it("honors year-All month filter", () => {
    expect(
      resolveBudgetSpendPeriod({ year: "2025", month: "all" }, rows, now),
    ).toEqual({ year: 2025, month: "all" });
  });

  it("keeps the live month even before rows exist", () => {
    expect(
      clampBudgetSpendPeriodToData(
        { year: 2026, month: 7 },
        rows,
        currentBudgetCalendarPeriod(now),
      ),
    ).toEqual({ year: 2026, month: 7 });
  });

  it("keeps year-All when the year has data", () => {
    expect(
      clampBudgetSpendPeriodToData(
        { year: 2025, month: "all" },
        rows,
        currentBudgetCalendarPeriod(now),
      ),
    ).toEqual({ year: 2025, month: "all" });
  });
});

describe("listBudgetSpendMonthsForYear", () => {
  const rows = [{ year: 2026, month: 6 }];
  const now = new Date(2026, 6, 13);

  it("includes the live calendar month for the current year", () => {
    expect(
      listBudgetSpendMonthsForYear(
        rows,
        2026,
        currentBudgetCalendarPeriod(now),
      ),
    ).toEqual([6, 7]);
  });
});

describe("budgetSpendBookingHref", () => {
  it("opens the booking month and preserves person", () => {
    expect(
      budgetSpendBookingHref("2026-03-12", {
        tx: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        person: "me",
      }),
    ).toBe(
      "/budget/spend?year=2026&month=3&tx=aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee&person=me",
    );
  });

  it("falls back to Actuals when the date is unusable", () => {
    expect(budgetSpendBookingHref("not-a-date")).toBe("/budget/spend");
  });
});

describe("budgetSpendMissingPeriodHref", () => {
  it("does not replace a live year and month, including year-All", () => {
    expect(
      budgetSpendMissingPeriodHref("?year=2026&month=9", {
        year: 2026,
        month: "all",
      }),
    ).toBeNull();
    expect(
      budgetSpendMissingPeriodHref("?year=2026&month=all", {
        year: 2026,
        month: 9,
      }),
    ).toBeNull();
  });

  it("fills from the address bar when year or month is missing", () => {
    expect(budgetSpendMissingPeriodHref("", { year: 2026, month: 9 })).toBe(
      "/budget/spend?year=2026&month=9",
    );
    expect(
      budgetSpendMissingPeriodHref("?reconcile=1", { year: 2026, month: 7 }),
    ).toBe("/budget/spend?year=2026&month=7&reconcile=1");
    expect(
      budgetSpendMissingPeriodHref("?year=2026", {
        year: 2026,
        month: "all",
      }),
    ).toBe("/budget/spend?year=2026&month=all");
  });
});

describe("budgetSpendOpenHref", () => {
  it("builds a canonical href when year/month are missing", () => {
    expect(
      budgetSpendOpenHref({ reconcile: "1" }, { year: 2026, month: 7 }),
    ).toBe("/budget/spend?year=2026&month=7&reconcile=1");
  });

  it("returns null when both params are present", () => {
    expect(
      budgetSpendOpenHref(
        { year: "2026", month: "6" },
        { year: 2026, month: 7 },
      ),
    ).toBeNull();
  });

  it("preserves import deep link when adding year and month", () => {
    expect(budgetSpendOpenHref({ import: "1" }, { year: 2026, month: 7 })).toBe(
      "/budget/spend?year=2026&month=7&import=1",
    );
  });

  it("preserves create=1 when adding year and month", () => {
    expect(budgetSpendOpenHref({ create: "1" }, { year: 2026, month: 7 })).toBe(
      "/budget/spend?year=2026&month=7&create=1",
    );
  });

  it("copies a UUID accountId and drops junk", () => {
    expect(
      budgetSpendOpenHref(
        { accountId: "550e8400-e29b-41d4-a716-446655440000" },
        { year: 2026, month: 7 },
      ),
    ).toBe(
      "/budget/spend?year=2026&month=7&accountId=550e8400-e29b-41d4-a716-446655440000",
    );
    expect(
      budgetSpendOpenHref(
        { accountId: "not-a-uuid" },
        { year: 2026, month: 7 },
      ),
    ).toBe("/budget/spend?year=2026&month=7");
  });
});

describe("isBudgetSpendCreateOpen", () => {
  it("opens only on create=1", () => {
    expect(isBudgetSpendCreateOpen("1")).toBe(true);
    expect(isBudgetSpendCreateOpen(["1"])).toBe(true);
    expect(isBudgetSpendCreateOpen("true")).toBe(false);
    expect(isBudgetSpendCreateOpen(null)).toBe(false);
    const params = new URLSearchParams("create=1&accountId=x");
    stripBudgetSpendCreateParam(params);
    expect(params.get("create")).toBeNull();
    expect(params.get("accountId")).toBe("x");
  });
});
