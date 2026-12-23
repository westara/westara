import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { BankCsvReviewTable } from "@/components/captain/intelligence/bank-csv-review-table";
import type { BankCsvImportView } from "@/hooks/use-bank-csv-import";

vi.mock("@/hooks/use-budget-copy", () => ({ useBudgetCopy: () => ({}) }));
vi.mock("@/hooks/use-budget-category-options", () => ({
  useBudgetCategoryOptions: () => [],
}));
vi.mock("@/components/captain/budget/budget-writable-category-field", () => ({
  BudgetWritableCategoryField: () => null,
}));
vi.mock("@/components/captain/budget/budget-save-as-rule-button", () => ({
  BudgetSaveAsRuleButton: () => null,
}));
vi.mock("@/components/captain/explain-number-link", () => ({
  ExplainNumberLink: () => null,
}));
vi.mock("@/components/ui/formatted-amount", () => ({
  FormattedAmount: () => null,
}));

const SKIP = "Schon vorhanden · gleicher Tag und Betrag";

function render(isMobile: boolean): string {
  const row = {
    id: "r1",
    date: "2026-03-14",
    description: "SYNLAB MVZ Berlin GmbH",
    amount: 48.2,
    flow: "expense",
    category: "",
    flags: [],
  };
  const imp = {
    isMobile,
    copy: {
      filterAria: "Filter",
      table: {
        date: "Datum",
        flow: "Art",
        description: "Beschreibung",
        category: "Kategorie",
        amount: "Betrag",
        flowIn: "Ein",
        flowOut: "Aus",
        rowSkipLabel: () => SKIP,
      },
    },
    result: { duplicateCount: 0, anomalyCount: 0 },
    tableFilter: "all",
    tableFilterOptions: [
      { value: "all", label: "Alle" },
      { value: "expense", label: "Ausgaben" },
      { value: "income", label: "Einnahmen" },
    ],
    setTableFilter: () => {},
    importTruncated: null,
    loading: false,
    ruleAppliedRowIds: new Set(),
    visibleRows: [row],
    pagedRows: [row],
    importRowMarks: new Map([["r1", "duplicate"]]),
    autopilotCopy: { remembered: "" },
    categoryLabel: (c: string) => c,
    categoriesForRow: () => [],
    rememberedPayees: [],
  } as unknown as BankCsvImportView;
  return renderToStaticMarkup(
    createElement(BankCsvReviewTable, { imp, inModal: true }),
  );
}

describe("BankCsvReviewTable layout (zhOZfLs)", () => {
  it("lets the skip label wrap under the payee instead of squeezing it", () => {
    const html = render(false);
    expect(html).toContain(
      'class="flex min-w-0 flex-wrap items-baseline gap-x-2"',
    );
    expect(html).toMatch(
      /class="min-w-0 max-w-full truncate font-medium[^"]*"/,
    );
    const skip = html.match(
      /<span class="([^"]*)" title="Schon vorhanden · gleicher Tag und Betrag">/,
    );
    expect(skip?.[1]).toBe(
      "min-w-0 max-w-full captain-type-meta font-normal tabular-nums text-muted-foreground",
    );
    expect(skip?.[1]).not.toMatch(/shrink-0|truncate/);
    expect(html).not.toContain("min-w-[8rem]");
    // Full payee stays in the cell title.
    expect(html).toContain('title="SYNLAB MVZ Berlin GmbH"');
  });

  it("scopes the no-wrap filter class to this control (desktop and mobile)", () => {
    expect(render(false)).toContain("captain-segmented--import-filter");
    expect(render(true)).toContain("captain-segmented--import-filter");
    const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
    expect(css).toMatch(
      /\.captain-segmented--import-filter\[data-sliding-thumb="true"\]:not\(\.w-auto\)\s+\.captain-segmented-item__label[\s\S]*?white-space: nowrap;/,
    );
  });

  it("renders matched record date and amount in desktop and mobile skip labels (353224114)", () => {
    const row = {
      id: "r1",
      date: "2026-12-21",
      description: "DIAMOND BARBERSHOP",
      amount: 20,
      currency: "EUR",
      flow: "expense",
      category: "",
      flags: [],
    };
    const buildImp = (isMobile: boolean) =>
      ({
        isMobile,
        formatLocale: "de-DE",
        copy: {
          filterAria: "Filter",
          duplicates: (n: number) => `${n} Duplikate`,
          table: {
            date: "Datum",
            flow: "Art",
            description: "Beschreibung",
            category: "Kategorie",
            amount: "Betrag",
            flowIn: "Ein",
            flowOut: "Aus",
            rowSkipLabel: (
              _mark: string,
              match?: { date: string; amount: string },
            ) =>
              match
                ? `Schon gespeichert · ${match.date}, ${match.amount}`
                : SKIP,
          },
        },
        result: { duplicateCount: 1, anomalyCount: 0 },
        tableFilter: "all",
        tableFilterOptions: [{ value: "all", label: "Alle" }],
        setTableFilter: () => {},
        importTruncated: null,
        loading: false,
        ruleAppliedRowIds: new Set(),
        visibleRows: [row],
        pagedRows: [row],
        importRowMarks: new Map([["r1", "skip_duplicate"]]),
        importRowSkipMatches: new Map([
          ["r1", { date: "2026-12-21", amount: 20 }],
        ]),
        autopilotCopy: { remembered: "" },
        categoryLabel: (c: string) => c,
        categoriesForRow: () => [],
        rememberedPayees: [],
      }) as unknown as BankCsvImportView;

    for (const isMobile of [false, true]) {
      const html = renderToStaticMarkup(
        createElement(BankCsvReviewTable, {
          imp: buildImp(isMobile),
          inModal: true,
        }),
      );
      expect(html).toContain("Schon gespeichert · 21.12.2026,");
      expect(html).toContain("20,00");
    }
  });
});
