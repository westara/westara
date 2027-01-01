import { describe, expect, it } from "vitest";

import {
  buildCategoryGravityFromBudgetRows,
  buildCfoPack,
  CFO_PACK_TOP_MAX,
  cfoPackAsOfFromPeriod,
  cfoPackFromCategoryGravity,
  cfoPackIsViewingCurrentPeriod,
  cfoPackReferenceAsOf,
  cfoPackTodayIso,
} from "@/lib/captain/ai/cfo-pack-shared";

describe("cfoPackAsOfFromPeriod", () => {
  it("uses the last calendar day of the month", () => {
    expect(cfoPackAsOfFromPeriod(2026, 8)).toBe("2026-08-31");
    expect(cfoPackAsOfFromPeriod(2026, 2)).toBe("2026-02-28");
  });
});

describe("cfoPackTodayIso", () => {
  it("uses Europe/Berlin on 1 Oct 00:30 CEST (not UTC date)", () => {
    const earlyOctBerlin = new Date("2026-09-30T22:30:00.000Z");
    expect(cfoPackTodayIso(earlyOctBerlin, "Europe/Berlin")).toBe("2026-10-01");
  });
});

describe("cfoPackReferenceAsOf", () => {
  it("clamps to today inside the current month", () => {
    expect(
      cfoPackReferenceAsOf(2026, 10, new Date("2026-10-08T12:00:00Z")),
    ).toBe("2026-10-08");
  });

  it("uses month end for completed months", () => {
    expect(
      cfoPackReferenceAsOf(2026, 8, new Date("2026-10-08T12:00:00Z")),
    ).toBe("2026-08-31");
  });
});

describe("cfoPackIsViewingCurrentPeriod", () => {
  const today = new Date("2026-10-08T12:00:00Z");

  it("treats year-all as current", () => {
    expect(cfoPackIsViewingCurrentPeriod(2026, null, today)).toBe(true);
  });

  it("matches the calendar month", () => {
    expect(cfoPackIsViewingCurrentPeriod(2026, 10, today)).toBe(true);
    expect(cfoPackIsViewingCurrentPeriod(2026, 9, today)).toBe(false);
  });
});

describe("buildCategoryGravityFromBudgetRows", () => {
  it("ranks spend mix for the viewed period and skips transfers", () => {
    expect(
      buildCategoryGravityFromBudgetRows([
        {
          category: "Rent",
          flow: "expense",
          actual: 678,
          planned: 678,
        },
        {
          category: "Childcare & School",
          flow: "expense",
          actual: 153,
          planned: 200,
        },
        {
          category: "Entertainment & Sports",
          flow: "expense",
          actual: 82,
          planned: 50,
        },
        {
          category: "Account transfer",
          flow: "expense",
          actual: 5000,
          planned: 0,
        },
        { category: "Salary", flow: "income", actual: 3000, planned: 3000 },
      ]),
    ).toEqual([
      { category: "Rent", weightPct: 74.3, variance: 0 },
      { category: "Childcare & School", weightPct: 16.8, variance: -47 },
      { category: "Entertainment & Sports", weightPct: 9, variance: 32 },
    ]);
  });

  it("builds a gravity-only pack for Actuals Top spend", () => {
    const gravity = buildCategoryGravityFromBudgetRows([
      { category: "Rent", flow: "expense", actual: 100, planned: 100 },
    ]);
    const pack = cfoPackFromCategoryGravity("2026-08-31", gravity);
    expect(pack.asOf).toBe("2026-08-31");
    expect(pack.categoryGravity[0]).toEqual({
      category: "Rent",
      weightPct: 100,
      variance: 0,
    });
  });

  it("ranks top income when flow is income", () => {
    expect(
      buildCategoryGravityFromBudgetRows(
        [
          { category: "Salary", flow: "income", actual: 3000, planned: 3000 },
          { category: "Bonus", flow: "income", actual: 500, planned: 0 },
          { category: "Rent", flow: "expense", actual: 1000, planned: 1000 },
        ],
        "income",
      ),
    ).toEqual([
      { category: "Salary", weightPct: 85.7, variance: 0 },
      { category: "Bonus", weightPct: 14.3, variance: 500 },
    ]);
  });
});

describe("buildCfoPack", () => {
  const asOf = "2026-08-31";

  it("uses saved money for the rate and consumption for the 3m runway", () => {
    const pack = buildCfoPack({
      asOf,
      cashOnHand: 9_000,
      actuals: [
        {
          id: "in-aug",
          date: "2026-08-10",
          payee: "Employer",
          flow: "income",
          amount: 3_000,
          category: "Salary",
        },
        {
          id: "groc",
          date: "2026-08-15",
          payee: "REWE",
          flow: "expense",
          amount: 1_200,
          category: "Groceries",
        },
        {
          id: "save",
          date: "2026-08-16",
          payee: "Depot",
          flow: "expense",
          amount: 800,
          category: "Savings",
        },
        {
          id: "xfer",
          date: "2026-08-17",
          payee: "Giro",
          flow: "expense",
          amount: 500,
          category: "Account transfer",
        },
        {
          id: "in-jun",
          date: "2026-06-10",
          payee: "Employer",
          flow: "income",
          amount: 3_000,
          category: "Salary",
        },
        {
          id: "rent",
          date: "2026-06-10",
          payee: "Landlord",
          flow: "expense",
          amount: 900,
          category: "Rent",
        },
      ],
      envelopeLines: [
        { category: "Groceries", planned: 800, actual: 1_200 },
        { category: "Rent", planned: 900, actual: 0 },
      ],
    });

    expect(pack.savingsRate.d30).toBe(26.7);
    expect(pack.savingsParts.d30.actual).toBe(800);
    expect(pack.burn).toBe(700);
    expect(pack.runwayMonths).toBe(12.9);
    // From the rent on 10 June to 31 August.
    expect(pack.spendingDays).toBe(83);
    expect(pack.categoryGravity[0]).toEqual({
      category: "Groceries",
      weightPct: 100,
      variance: 400,
    });
    expect(pack.incomeMix[0]?.payee).toBe("Employer");
    expect(pack).not.toHaveProperty("taxSketch");
    expect(pack).not.toHaveProperty("realisedPl");
    expect(pack).not.toHaveProperty("topWeights");
  });

  it("nulls runway without consumption and flags empty books", () => {
    const pack = buildCfoPack({
      asOf,
      cashOnHand: 2_000,
      actuals: [],
    });
    expect(pack.burn).toBe(0);
    expect(pack.runwayMonths).toBeNull();
    expect(pack.spendingDays).toBe(0);
    expect(pack.savingsRate).toEqual({ d30: null, d90: null, d365: null });
    expect(pack.emptyReason).toBe("need-90d");
  });

  it("lists spike bookings vs 90d payee median and new recurring this quarter", () => {
    const pack = buildCfoPack({
      asOf,
      cashOnHand: 1_000,
      actuals: [
        {
          id: "hist-1",
          date: "2026-06-05",
          payee: "REWE",
          flow: "expense",
          amount: 40,
          category: "Groceries",
        },
        {
          id: "hist-2",
          date: "2026-07-05",
          payee: "REWE",
          flow: "expense",
          amount: 40,
          category: "Groceries",
        },
        {
          id: "spike",
          date: "2026-08-12",
          payee: "REWE",
          flow: "expense",
          amount: 240,
          category: "Groceries",
        },
        {
          id: "new-a",
          date: "2026-07-02",
          payee: "Peloton",
          flow: "expense",
          amount: 30,
          category: "Subscriptions",
        },
        {
          id: "new-b",
          date: "2026-08-02",
          payee: "Peloton",
          flow: "expense",
          amount: 30,
          category: "Subscriptions",
        },
      ],
    });
    expect(pack.spike5[0]?.id).toBe("spike");
    expect(pack.newRecurring[0]).toEqual({
      payee: "Peloton",
      count: 2,
      amount: 60,
    });
    expect(pack.citations.some((c) => c.kind === "booking")).toBe(true);
  });

  it("nulls windows without income and keeps other windows numeric", () => {
    const pack = buildCfoPack({
      asOf,
      cashOnHand: 1_000,
      actuals: [
        {
          id: "old-in",
          date: "2025-09-15",
          payee: "Employer",
          flow: "income",
          amount: 3_000,
          category: "Salary",
        },
        {
          id: "groc",
          date: "2026-08-10",
          payee: "REWE",
          flow: "expense",
          amount: 100,
          category: "Groceries",
        },
      ],
    });
    expect(pack.savingsRate.d30).toBeNull();
    expect(pack.savingsRate.d90).toBeNull();
    expect(pack.savingsRate.d365).toBe(0);
    expect(pack.emptyReason).toBeNull();
  });

  it("collapses FX variants to one stem and drops ABSCHLUSS PER", () => {
    const pack = buildCfoPack({
      asOf,
      cashOnHand: 1_000,
      actuals: [
        {
          id: "netto-eur",
          date: "2026-07-12",
          payee:
            "Netto Marken-Discount DE Neustadt EUR 6,48 Umsatz vom 12.07.2026",
          flow: "expense",
          amount: 28,
          category: "Groceries",
        },
        {
          id: "netto-usd",
          date: "2026-07-12",
          payee: "Netto Marken-Discount USD 7.00",
          flow: "expense",
          amount: 28,
          category: "Groceries",
        },
        {
          id: "netto-aug",
          date: "2026-08-12",
          payee: "Netto Marken-Discount EUR 6,48",
          flow: "expense",
          amount: 28,
          category: "Groceries",
        },
        {
          id: "close-a",
          date: "2026-07-31",
          payee: "ABSCHLUSS PER 31.07.2026",
          flow: "expense",
          amount: 9.5,
          category: "Fees",
        },
        {
          id: "close-b",
          date: "2026-08-31",
          payee: "ABSCHLUSS PER 31.08.2026",
          flow: "expense",
          amount: 9.5,
          category: "Fees",
        },
        {
          id: "hist-1",
          date: "2026-06-05",
          payee: "REWE SAGT DANKE MREF: 40000001 EREF: 123 IBAN: DE00",
          flow: "expense",
          amount: 40,
          category: "Groceries",
        },
        {
          id: "hist-2",
          date: "2026-07-05",
          payee: "REWE Markt",
          flow: "expense",
          amount: 40,
          category: "Groceries",
        },
        {
          id: "spike-iban",
          date: "2026-08-12",
          payee: "REWE SAGT DANKE MREF: 999 EREF: 123 IBAN: DE99",
          flow: "expense",
          amount: 240,
          category: "Groceries",
        },
      ],
    });
    expect(pack.newRecurring).toHaveLength(1);
    expect(pack.newRecurring[0]?.payee).toMatch(/netto/i);
    expect(pack.newRecurring[0]?.count).toBe(2);
    expect(pack.newRecurring.some((row) => /abschluss/i.test(row.payee))).toBe(
      false,
    );
    expect(pack.spike5[0]?.id).toBe("spike-iban");
    expect(pack.spike5[0]?.payee).toBe("REWE Sagt Danke");
    expect(pack.spike5[0]?.payee).not.toMatch(/IBAN/i);
    expect(pack.spike5.some((row) => /abschluss/i.test(row.payee))).toBe(false);
  });

  it("does not mark a stem new recurring when it already billed last quarter", () => {
    const pack = buildCfoPack({
      asOf,
      cashOnHand: 1_000,
      actuals: [
        {
          id: "old-a",
          date: "2026-04-02",
          payee: "Peloton",
          flow: "expense",
          amount: 30,
          category: "Subscriptions",
        },
        {
          id: "new-a",
          date: "2026-07-02",
          payee: "Peloton",
          flow: "expense",
          amount: 30,
          category: "Subscriptions",
        },
        {
          id: "new-b",
          date: "2026-08-02",
          payee: "Peloton",
          flow: "expense",
          amount: 30,
          category: "Subscriptions",
        },
      ],
    });
    expect(pack.newRecurring).toEqual([]);
  });

  it("caps gravity and income mix", () => {
    const actuals = Array.from({ length: 8 }, (_, i) => ({
      id: `c-${i}`,
      date: "2026-08-04",
      payee: `Shop ${i}`,
      flow: "expense" as const,
      amount: 100 - i,
      category: `Cat ${i}`,
    }));
    const pack = buildCfoPack({ asOf, cashOnHand: 0, actuals });
    expect(pack.categoryGravity).toHaveLength(CFO_PACK_TOP_MAX);
    expect(pack.categoryGravity[0]?.category).toBe("Cat 0");
  });
});
