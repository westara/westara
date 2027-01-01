/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BudgetCategorySummaryMobileList } from "@/components/captain/budget/budget-category-summary-mobile";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { CategorySummaryRow } from "@/lib/captain/budget/budget-category-summary-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const row: CategorySummaryRow = {
  key: "Savings-expense",
  category: "Savings",
  flow: "expense",
  planned: 500,
  actual: 400,
  variance: -100,
  sharePct: 100,
  spentPct: 80,
  lineCount: 1,
  planLineCount: 1,
  monthCount: 1,
};

function render(selectedCategory: string | null = null) {
  const onActivate = vi.fn();
  const list = createElement(BudgetCategorySummaryMobileList, {
    rows: [row],
    flow: "expense",
    totals: { actual: 400, variance: -100 },
    totalsLabel: "Total",
    selectedCategory,
    flowFilter: "all",
    categoryLabel: (category) => category,
    clearCategoryAria: (category) => `Clear ${category}`,
    showCategoryAria: (category) => `Show ${category}`,
    rowSubtitleFor: () => ({ text: "Fixed" }),
    progressColumn: "of plan",
    rowTotalAria: (category) => `${category} total`,
    savingsTip: () => "300 € category, 100 € own account",
    flowActual: (amount) => `${amount} €`,
    money: (amount) => `${amount} €`,
    signed: (amount) => `${amount} €`,
    onActivate,
  });
  act(() => root.render(createElement(TooltipProvider, null, list)));
  return onActivate;
}

const tip = () =>
  host.querySelector<HTMLButtonElement>("[data-testid='savings-line-actual']");
const category = (name: string) =>
  host.querySelector<HTMLButtonElement>(`button[aria-label='${name}']`);

describe("BudgetCategorySummaryMobileList", () => {
  it("keeps the savings tip next to the category button, not inside it", () => {
    render();
    expect(host.querySelector("button button")).toBeNull();
    expect(tip()?.textContent).toContain("400");
    expect(category("Show Savings")).not.toBeNull();
  });

  it("filters from the row, not from the tip", () => {
    const onActivate = render();
    act(() => tip()?.click());
    expect(onActivate).not.toHaveBeenCalled();
    act(() => category("Show Savings")?.click());
    expect(onActivate).toHaveBeenCalledExactlyOnceWith("Savings", "expense");
  });

  it("says which category is selected", () => {
    render("Savings");
    expect(category("Clear Savings")?.getAttribute("aria-pressed")).toBe(
      "true",
    );
  });
});
