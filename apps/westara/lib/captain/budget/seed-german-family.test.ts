import { describe, expect, it } from "vitest";
import {
  BUDGET_SEED_ACTUALS_THROUGH,
  BUDGET_SEED_END_YEAR,
  BUDGET_SEED_START_YEAR,
  budgetSeedRandom,
  buildGermanFamilyBudgetSeed,
  defaultBudgetSeedOptions,
  GERMAN_FAMILY_INCOME,
  summarizeBudgetSeed,
} from "@/lib/captain/budget/seed-german-family";

const CLOSED = defaultBudgetSeedOptions();

describe("buildGermanFamilyBudgetSeed", () => {
  const rows = buildGermanFamilyBudgetSeed(CLOSED);

  it("covers Jan 2025 – Dec 2026 with all categories", () => {
    const years = BUDGET_SEED_END_YEAR - BUDGET_SEED_START_YEAR + 1;
    const expenseMonthlyLines = 11;
    const expenseYearlyFixed = 2;
    const expenseOneTimeMonths = 12;
    const incomeMonthly = 2;
    const incomeQuarterly = 1;
    const expectedPerYear =
      expenseMonthlyLines * 12 +
      expenseYearlyFixed +
      expenseOneTimeMonths +
      incomeMonthly * 12 +
      incomeQuarterly * 4;
    expect(rows).toHaveLength(years * expectedPerYear);
    expect(
      rows.every(
        (r) =>
          r.entryKind === "fixed" ||
          r.entryKind === "variable" ||
          r.entryKind === "one_time",
      ),
    ).toBe(true);
    expect(
      rows
        .filter((r) => r.category === "Health & Medical")
        .every((r) => r.recurrence === "yearly" && r.month === 1),
    ).toBe(true);
    expect(
      rows.filter(
        (r) => r.flow === "income" && r.category === "Salary — Full-time",
      ),
    ).toHaveLength(years * 12);
    expect(
      rows
        .filter((r) => r.category === "Groceries")
        .every((r) => r.entryKind === "variable" && r.recurrence === ""),
    ).toBe(true);
    expect(
      rows
        .filter((r) => r.category === "Rent")
        .every((r) => r.entryKind === "fixed" && r.recurrence === "monthly"),
    ).toBe(true);
    expect(
      rows
        .filter((r) => r.category === "Donations")
        .every((r) => r.entryKind === "variable" && r.recurrence === ""),
    ).toBe(true);
  });

  it("defaults actuals through June of seed end year", () => {
    expect(CLOSED).toEqual({
      closedThroughYear: BUDGET_SEED_ACTUALS_THROUGH.year,
      closedThroughMonth: BUDGET_SEED_ACTUALS_THROUGH.month,
    });
  });

  it("keeps planned expenses below household income with positive surplus", () => {
    const summary = summarizeBudgetSeed(rows);
    expect(summary.avgMonthlyIncomePlanned).toBeGreaterThan(
      GERMAN_FAMILY_INCOME.totalNetEur,
    );
    expect(summary.avgMonthlyIncomePlanned).toBeLessThan(5600);
    expect(summary.avgMonthlyExpensePlanned).toBeGreaterThan(4500);
    expect(summary.avgMonthlyExpensePlanned).toBeLessThan(
      GERMAN_FAMILY_INCOME.totalNetEur,
    );
    expect(summary.avgMonthlyNetPlanned).toBeGreaterThan(0);
  });

  it("zeros actuals after the closed-through month", () => {
    const future = rows.filter(
      (r) =>
        r.year > CLOSED.closedThroughYear ||
        (r.year === CLOSED.closedThroughYear &&
          r.month > CLOSED.closedThroughMonth),
    );
    expect(future.length).toBeGreaterThan(0);
    expect(future.every((r) => r.actual === 0)).toBe(true);
  });

  it("fills full actuals through June 2026", () => {
    const jun2026 = rows.filter(
      (r) =>
        r.year === CLOSED.closedThroughYear &&
        r.month === CLOSED.closedThroughMonth,
    );
    const rent = jun2026.find((r) => r.category === "Rent");
    const salary = jun2026.find(
      (r) => r.flow === "income" && r.category === "Salary — Full-time",
    );
    const groceries = jun2026.find((r) => r.category === "Groceries");
    expect(rent?.actual).toBe(rent?.planned);
    expect(salary?.actual).toBe(salary?.planned);
    expect(groceries?.actual).toBeGreaterThan(0);
    expect(
      jun2026.filter((r) => r.flow === "expense" && r.actual > 0).length,
    ).toBeGreaterThan(8);
  });

  it("fills actuals for all closed months including 2025", () => {
    const jan2025 = rows.filter((r) => r.year === 2025 && r.month === 1);
    expect(jan2025.every((r) => r.actual > 0 || r.planned === 0)).toBe(true);
    const closedMonthly = rows.filter(
      (r) =>
        (r.year < CLOSED.closedThroughYear ||
          (r.year === CLOSED.closedThroughYear &&
            r.month <= CLOSED.closedThroughMonth)) &&
        r.recurrence === "monthly",
    );
    expect(
      closedMonthly
        .filter((r) => r.category === "Rent")
        .every((r) => r.actual > 0),
    ).toBe(true);
  });

  it("varies savings and gifts for realistic stress months", () => {
    const dec2025 = rows.filter((r) => r.year === 2025 && r.month === 12);
    const savings = dec2025.find((r) => r.category === "Savings");
    const gifts = dec2025.find((r) => r.category === "Gifts & Events");
    expect(savings?.actual).toBeLessThan(savings?.planned ?? 0);
    expect(gifts?.actual).toBeGreaterThan(gifts?.planned ?? 0);
  });

  it("is deterministic", () => {
    const a = buildGermanFamilyBudgetSeed(CLOSED);
    const b = buildGermanFamilyBudgetSeed(CLOSED);
    expect(a).toEqual(b);
  });

  it("keeps English category keys for both locales (UI localizes labels)", () => {
    const en = buildGermanFamilyBudgetSeed({ ...CLOSED, locale: "en" });
    const de = buildGermanFamilyBudgetSeed({ ...CLOSED, locale: "de" });
    expect(en.map((r) => r.category)).toEqual(de.map((r) => r.category));
    expect(en.some((r) => r.category === "Salary — Full-time")).toBe(true);
  });

  it("localizes free-text notes by locale", () => {
    const en = buildGermanFamilyBudgetSeed({ ...CLOSED, locale: "en" });
    const de = buildGermanFamilyBudgetSeed({ ...CLOSED, locale: "de" });
    const enRent = en.find(
      (r) => r.category === "Rent" && r.year === 2025 && r.month === 1,
    );
    const deRent = de.find(
      (r) => r.category === "Rent" && r.year === 2025 && r.month === 1,
    );
    expect(enRent?.notes).toMatch(/Warm rent/i);
    expect(deRent?.notes).toMatch(/Warmmiete/);
    expect(enRent?.notes).not.toEqual(deRent?.notes);
  });
});

describe("budgetSeedRandom", () => {
  it("returns stable values between 0 and 1", () => {
    const a = budgetSeedRandom(2025, 3, "Groceries");
    const b = budgetSeedRandom(2025, 3, "Groceries");
    expect(a).toBe(b);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(1);
  });
});
