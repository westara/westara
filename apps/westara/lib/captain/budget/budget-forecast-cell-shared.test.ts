import { describe, expect, it } from "vitest";
import { normalizeBudgetDraftNotesDisplay } from "@/lib/captain/budget/budget-draft-from-actuals-shared";
import { createBudgetForecastCellCopy } from "@/lib/captain/budget/budget-forecast-cell-copy-shared";
import {
  buildCategoryTooltip,
  buildForecastAmountTooltip,
  forecastAmountTooltipHasExtra,
  resolveForecastCellEntry,
} from "@/lib/captain/budget/budget-forecast-cell-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { createTestNamespaceTranslator } from "@/lib/captain/i18n/test-namespace-translator-shared";
import en from "@/messages/en.json";

function testForecastCellCopy() {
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

const housingJan: BudgetEntryRow = {
  id: "jan",
  year: 2025,
  month: 1,
  category: "Housing",
  flow: "expense",
  entryKind: "fixed",
  recurrence: "monthly",
  planned: 1000,
  actual: 0,
  variance: 0,
  notes: "January rent",
  updatedAt: "2025-01-10T10:00:00.000Z",
};

const housingFeb: BudgetEntryRow = {
  id: "feb",
  year: 2025,
  month: 2,
  category: "Housing",
  flow: "expense",
  entryKind: "fixed",
  recurrence: "monthly",
  planned: 1000,
  actual: 0,
  variance: 0,
  notes: null,
};

const quarterlyTransport: BudgetEntryRow = {
  id: "q",
  year: 2025,
  month: 2,
  category: "Transport",
  flow: "expense",
  entryKind: "fixed",
  recurrence: "quarterly",
  planned: 300,
  actual: 0,
  variance: 0,
  notes: "Insurance",
};

const line = {
  key: "expense:fixed:monthly:Housing",
  category: "Housing",
  flow: "expense" as const,
  entryKind: "fixed" as const,
  recurrence: "monthly" as const,
};

describe("resolveForecastCellEntry", () => {
  it("returns the direct month row when present", () => {
    expect(
      resolveForecastCellEntry([housingJan, housingFeb], 2025, line, 2)?.id,
    ).toBe("feb");
  });

  it("returns spread anchor for quarterly months without a direct row", () => {
    const transportLine = {
      key: "expense:fixed:quarterly:Transport",
      category: "Transport",
      flow: "expense" as const,
      entryKind: "fixed" as const,
      recurrence: "quarterly" as const,
    };
    expect(
      resolveForecastCellEntry([quarterlyTransport], 2025, transportLine, 5)
        ?.id,
    ).toBe("q");
  });

  it("returns null when no row matches the cell", () => {
    expect(resolveForecastCellEntry([housingJan], 2025, line, 6)).toBeNull();
  });

  it("does not resolve a fixed line cell to a variable twin of the same category", () => {
    const fixed: BudgetEntryRow = {
      id: "fixed-cap",
      year: 2025,
      month: 3,
      category: "Capital Returns",
      flow: "income",
      entryKind: "fixed",
      recurrence: "monthly",
      planned: 100,
      actual: 0,
      variance: -100,
      notes: null,
    };
    const variable: BudgetEntryRow = {
      id: "var-cap",
      year: 2025,
      month: 3,
      category: "Capital Returns",
      flow: "income",
      entryKind: "variable",
      recurrence: null,
      planned: 50,
      actual: 80,
      variance: 30,
      notes: null,
    };
    const fixedLine = {
      key: "income:fixed:monthly:Capital Returns",
      category: "Capital Returns",
      flow: "income" as const,
      entryKind: "fixed" as const,
      recurrence: "monthly" as const,
    };
    expect(
      resolveForecastCellEntry([fixed, variable], 2025, fixedLine, 3)?.id,
    ).toBe("fixed-cap");
    const variableLine = {
      key: "income:variable:once:Capital Returns",
      category: "Capital Returns",
      flow: "income" as const,
      entryKind: "variable" as const,
      recurrence: null,
    };
    expect(
      resolveForecastCellEntry([fixed, variable], 2025, variableLine, 3)?.id,
    ).toBe("var-cap");
  });
});

describe("buildForecastAmountTooltip", () => {
  const copy = testForecastCellCopy();

  it("includes notes and edit action for filled cells", () => {
    const tooltip = buildForecastAmountTooltip({
      year: 2025,
      month: 1,
      line,
      amount: 1000,
      meta: {
        entryId: "jan",
        planned: 1000,
        notes: "January rent",
        anchorMonth: 1,
        source: "direct",
        updatedAt: housingJan.updatedAt ?? null,
      },
      copy,
    });
    expect(tooltip.action).toBe("Click to edit");
    expect(tooltip.notes).toBe("January rent");
    expect(tooltip.amountLabel).toBe("Planned");
  });

  it("normalizes legacy projected draft notes in tooltips", () => {
    const tooltip = buildForecastAmountTooltip({
      year: 2025,
      month: 1,
      line,
      amount: 1000,
      meta: {
        entryId: "jan",
        planned: 1000,
        notes: "Projected from last bill (2 logged months)",
        anchorMonth: 1,
        source: "direct",
        updatedAt: null,
      },
      copy,
    });
    expect(tooltip.notes).toBe("Projected");
  });

  it("suggests add for empty cells", () => {
    const tooltip = buildForecastAmountTooltip({
      year: 2025,
      month: 6,
      line,
      amount: 0,
      copy,
    });
    expect(tooltip.action).toBe("Click to add");
    expect(tooltip.emptyMessage).toContain("Nothing planned");
    expect(forecastAmountTooltipHasExtra(tooltip)).toBe(false);
  });

  it("keeps a hover panel only for notes, spread, or a skipped bill month", () => {
    const withNotes = buildForecastAmountTooltip({
      year: 2025,
      month: 1,
      line,
      amount: 1000,
      meta: {
        entryId: "jan",
        planned: 1000,
        notes: "January rent",
        anchorMonth: 1,
        source: "direct",
        updatedAt: null,
      },
      copy,
    });
    expect(forecastAmountTooltipHasExtra(withNotes)).toBe(true);

    const filled = buildForecastAmountTooltip({
      year: 2025,
      month: 1,
      line,
      amount: 1000,
      copy,
    });
    expect(forecastAmountTooltipHasExtra(filled)).toBe(false);
  });
});

describe("buildCategoryTooltip", () => {
  const copy = testForecastCellCopy();

  it("uses income-safe kind labels for variable income lines", () => {
    const tooltip = buildCategoryTooltip(
      {
        key: "income:variable:once:Dividends & Interest",
        category: "Dividends & Interest",
        flow: "income",
        entryKind: "variable",
        recurrence: null,
      },
      copy,
    );
    expect(tooltip.schedule).toBe("Variable income");
    expect(tooltip.schedule).not.toContain("Flexible spending");
  });
});

describe("normalizeBudgetDraftNotesDisplay", () => {
  it("shortens legacy projected and drafted notes", () => {
    expect(
      normalizeBudgetDraftNotesDisplay(
        "Projected from category average (3 logged months)",
      ),
    ).toBe("Projected");
    expect(normalizeBudgetDraftNotesDisplay("Drafted from actuals")).toBe(
      "From actuals",
    );
    expect(normalizeBudgetDraftNotesDisplay("January rent")).toBe(
      "January rent",
    );
  });
});
