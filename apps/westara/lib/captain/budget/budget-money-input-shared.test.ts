import { describe, expect, it } from "vitest";

import {
  budgetMoneyFormatRoundTrips,
  formatBudgetMoneyInput,
  parseBudgetMoneyInput,
} from "@/lib/captain/budget/budget-money-input-shared";

describe("budget money input (no thousands grouping trap)", () => {
  it("formats without grouping so ≥1000 EUR round-trips", () => {
    expect(formatBudgetMoneyInput(1234)).toBe("1234,00");
    expect(parseBudgetMoneyInput("1234,00")).toBe(1234);
    expect(budgetMoneyFormatRoundTrips(1234)).toBe(true);
    expect(budgetMoneyFormatRoundTrips(1234.56)).toBe(true);
  });

  it("parses empty as null and accepts German decimals", () => {
    expect(parseBudgetMoneyInput("")).toBeNull();
    expect(parseBudgetMoneyInput("  ")).toBeNull();
    expect(parseBudgetMoneyInput("12,5")).toBe(12.5);
  });

  it("formats nullish as empty-ish via formatter defaults", () => {
    expect(formatBudgetMoneyInput(null)).toBe("");
    expect(formatBudgetMoneyInput(undefined)).toBe("");
  });
});
