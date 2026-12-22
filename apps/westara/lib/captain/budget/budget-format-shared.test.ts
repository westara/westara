import { describe, expect, it } from "vitest";

import {
  formatBudgetExpenseActual,
  formatBudgetFlowActual,
} from "@/lib/captain/budget/budget-format-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

describe("budget-format-shared", () => {
  it("shows expense actuals as negative outflows", () => {
    // formatSignedEur uses U+2212 minus + word joiner (protectNumericDisplay)
    expect(formatBudgetFlowActual(84.32, "expense", true)).toMatch(/^−/);
    expect(formatBudgetExpenseActual(1200, true)).toMatch(/^−/);
  });

  it("keeps income actuals positive", () => {
    expect(formatBudgetFlowActual(3000, "income", true)).not.toMatch(/^−/);
    expect(
      formatBudgetFlowActual(0, "expense", true, formatLocaleForUiLocale("de")),
    ).toBe("0,00 €");
  });

  it("formats portfolio-base USD for expense KPIs", () => {
    const de = formatLocaleForUiLocale("de");
    const label = formatBudgetExpenseActual(1200, true, de, "USD");
    expect(label).toMatch(/^−/);
    expect(label).toMatch(/\$|USD|US\$/);
    expect(label).not.toMatch(/€/);
  });
});
