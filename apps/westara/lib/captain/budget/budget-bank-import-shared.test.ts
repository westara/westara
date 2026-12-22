import { describe, expect, it } from "vitest";

import {
  budgetSpendImportHref,
  isBudgetSpendImportOpen,
  isCaptainBankQuickImportPath,
} from "@/lib/captain/budget/budget-bank-import-shared";

describe("isCaptainBankQuickImportPath", () => {
  it("matches forecast and actuals routes", () => {
    expect(isCaptainBankQuickImportPath("/budget")).toBe(true);
    expect(isCaptainBankQuickImportPath("/budget/spend")).toBe(true);
  });

  it("excludes Budget AI and autopilot", () => {
    expect(isCaptainBankQuickImportPath("/budget/intelligence")).toBe(false);
    expect(isCaptainBankQuickImportPath("/budget/rules")).toBe(false);
  });

  it("excludes portfolio routes", () => {
    expect(isCaptainBankQuickImportPath("/fleet")).toBe(false);
    expect(isCaptainBankQuickImportPath("/log")).toBe(false);
  });
});

describe("isBudgetSpendImportOpen", () => {
  it("accepts import=1 only", () => {
    expect(isBudgetSpendImportOpen("1")).toBe(true);
    expect(isBudgetSpendImportOpen(undefined)).toBe(false);
    expect(isBudgetSpendImportOpen("true")).toBe(false);
  });
});

describe("budgetSpendImportHref", () => {
  it("builds import deep link without period", () => {
    expect(budgetSpendImportHref()).toBe("/budget/spend?import=1");
  });

  it("includes year and month when provided", () => {
    expect(budgetSpendImportHref({ year: 2026, month: 3 })).toBe(
      "/budget/spend?import=1&year=2026&month=3",
    );
  });
});
