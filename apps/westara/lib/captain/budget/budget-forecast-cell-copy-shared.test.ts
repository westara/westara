import { describe, expect, it } from "vitest";

import { createBudgetForecastCellCopy } from "@/lib/captain/budget/budget-forecast-cell-copy-shared";
import { createTestNamespaceTranslator } from "@/lib/captain/i18n/test-namespace-translator-shared";
import en from "@/messages/en.json";

function enForecastCellCopy() {
  const t = createTestNamespaceTranslator(en.budget);
  return createBudgetForecastCellCopy({
    messages: {
      periodLabel: t("forecastTooltip.periodLabel"),
      spreadAnchor: t("forecastTooltip.spreadAnchor"),
      spreadFrom: t("forecastTooltip.spreadFrom"),
      updated: t("forecastTooltip.updated"),
      clickToEdit: t("forecastTooltip.clickToEdit"),
      clickToAdd: t("forecastTooltip.clickToAdd"),
      clickToAddForMonth: t("forecastTooltip.clickToAddForMonth"),
      clickToEditLine: t("forecastTooltip.clickToEditLine"),
      nothingPlannedForMonth: t("forecastTooltip.nothingPlannedForMonth"),
      noChargeThisMonth: t("forecastTooltip.noChargeThisMonth"),
      ariaNothingPlanned: t("forecastTooltip.ariaNothingPlanned"),
      ariaHasNotes: t("forecastTooltip.ariaHasNotes"),
    },
    formatLocale: "en-US",
    entryKindLabel: (kind, flow = "expense") =>
      flow === "income"
        ? t(`entryKind.${kind}.labelIncome`)
        : t(`entryKind.${kind}.label`),
    recurrenceLabel: (recurrence) => t(`recurrence.${recurrence}`),
    categoryLabel: (category) => category,
    categoryHint: () => undefined,
    plannedAmountLabel: t("form.planned"),
    expectedAmountLabel: t("form.expected"),
  });
}

describe("createBudgetForecastCellCopy", () => {
  it("localizes period labels with short month names", () => {
    const copy = enForecastCellCopy();
    expect(copy.periodLabel(2025, 1)).toBe("Jan 2025");
    expect(copy.periodLabel(2026, 9)).toBe("Sep 2026");
  });

  it("uses income entry-kind labels (not expense spending copy)", () => {
    const copy = enForecastCellCopy();
    expect(copy.entryKindLabel("variable", "income")).toBe("Variable income");
    expect(copy.entryKindLabel("variable", "expense")).toBe(
      "Flexible spending",
    );
    expect(copy.entryKindLabel("fixed", "income")).toBe("Fixed income");
  });
});
