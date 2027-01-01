/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BudgetInboxDesktopTable } from "@/components/captain/budget/budget-inbox-desktop-table";
import type { BudgetRowCategory } from "@/hooks/use-budget-row-category";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join(" ")}` : key,
}));
vi.mock("@/hooks/use-budget-copy", () => ({
  useBudgetCopy: () => ({ categoryLabel: (c: string) => c }),
}));
vi.mock("@/hooks/use-format-base-money", () => ({
  useFormatBaseMoney: () => ({
    formatLocale: "de-DE",
    flowActual: (amount: number) => `${amount.toFixed(2)} €`,
    signed: (n: number) => `${n.toFixed(2)} €`,
  }),
}));
vi.mock("@/components/captain/budget/booking-merchant-mark", () => ({
  BookingMerchantMark: () => null,
}));
vi.mock("@/components/captain/budget/budget-import-source-cell", () => ({
  BudgetImportSourceCell: () => null,
}));
vi.mock("@/components/captain/budget/budget-row-rule-offer", () => ({
  BudgetRowRuleOffer: () => null,
}));
vi.mock("@/components/captain/budget/budget-category-tile", () => ({
  BudgetCategoryTile: () => null,
}));
vi.mock("@/components/captain/budget/budget-inbox-category-cell", () => ({
  BudgetInboxCategoryCellView: () =>
    createElement("span", { "data-testid": "plain-category" }),
}));
vi.mock("@/components/captain/budget/budget-category-select", () => ({
  BudgetCategorySelect: (props: {
    defaultOpen?: boolean;
    suggestionValue?: string | null;
    onValueChange: (value: string) => void;
  }) =>
    createElement(
      "button",
      {
        type: "button",
        "data-testid": "select",
        "data-open": String(props.defaultOpen),
        "data-suggestion": props.suggestionValue ?? "",
        onClick: () => props.onValueChange("Groceries"),
      },
      "select",
    ),
}));

// Synthetic rows only.
function booking(over: Partial<BudgetTransactionRow> = {}) {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    date: "2026-12-03",
    payee: "Test Payee",
    amount: 10,
    flow: "expense",
    category: "Other",
    notes: null,
    accountId: "acc-a",
    importHash: null,
    importNote: null,
    cleared: false,
    splitRole: null,
    createdAt: "2026-12-03T00:00:00.000Z",
    updatedAt: "2026-12-03T00:00:00.000Z",
    ...over,
  } as unknown as BudgetTransactionRow;
}

const spend = {
  tableDate: "Date",
  tablePayee: "Payee",
  tableCategory: "Category",
  tableImportNote: "Account",
  tableImportNoteHint: "",
  tableAmount: "Amount",
  tableSum: "Sum",
  tableSumAria: "Sum of list",
  tableSumPartial: "partial",
};
const inbox = {
  editRowAria: (l: string) => `Edit ${l}`,
  partsWhisper: (n: number) => `${n} parts`,
  recategorizeHint: "hint",
  bankDetailsAria: (l: string) => `Bank details for ${l}`,
};

let host: HTMLDivElement;
let root: Root;
const save = vi.fn(async () => {});
const onEdit = vi.fn();

const clear = vi.fn(async () => {});

function mount(row: BudgetTransactionRow, selecting = false, settled = false) {
  const rowCategory: BudgetRowCategory = {
    optionsFor: () => [],
    suggestionFor: () => "Groceries",
    labelFor: (r) => r.payee,
    save,
    clear,
    person: null,
    refresh: () => {},
  };
  act(() =>
    root.render(
      createElement(BudgetInboxDesktopTable, {
        pageRows: [row],
        sortColumn: "date",
        sortDesc: true,
        onToggleSort: () => {},
        onEdit,
        importSourceForRow: () => ({}) as never,
        categoryLabel: (c: string) => c,
        spend,
        inbox,
        detailLabels: {
          originalPayeeLabel: "Bank name",
          bankMemoLabel: "Reference",
          importNoteLabel: "Import",
        },
        sumFormatted: "0",
        sumAmountClass: "",
        sumIsPartial: false,
        rowCategory,
        settled: new Map(settled ? [[row.id, row]] : []),
        selection: selecting
          ? {
              selected: new Set<string>(),
              pageState: "none" as const,
              onToggleRow: vi.fn(),
              onTogglePage: vi.fn(),
              selectPageAria: "Select all",
              selectRowAria: () => "Select",
            }
          : null,
      }),
    ),
  );
}

const trigger = () =>
  host.querySelector<HTMLButtonElement>("[data-budget-row-category] button");

beforeEach(() => {
  save.mockClear();
  onEdit.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("category in the booking row", () => {
  it("asks for a missing category and opens the list on the first click", () => {
    mount(booking());
    expect(trigger()?.textContent).toBe("choose");
    expect(trigger()?.getAttribute("aria-label")).toContain("Test Payee");
    act(() => trigger()?.click());
    const select = host.querySelector<HTMLElement>("[data-testid=select]");
    expect(select?.dataset.open).toBe("true");
    expect(select?.dataset.suggestion).toBe("Groceries");
  });

  it("saves the pick without opening the booking", () => {
    const row = booking();
    mount(row);
    act(() => trigger()?.click());
    act(() => host.querySelector<HTMLElement>("[data-testid=select]")?.click());
    expect(save).toHaveBeenCalledWith(row, "Groceries");
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("keeps Enter on the picker away from the row, and a row click opens it", () => {
    const row = booking({ category: "Rent" });
    mount(row);
    expect(trigger()?.textContent).toBe("Rent");
    act(() => {
      trigger()?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    expect(onEdit).not.toHaveBeenCalled();
    act(() => host.querySelector<HTMLElement>("tbody tr")?.click());
    expect(onEdit).toHaveBeenCalledWith(row);
  });

  it("ticks a booking that was just sorted, with undo in the row", () => {
    const row = booking({ category: "Groceries" });
    mount(row, false, true);
    const done = host.querySelector("[data-budget-row-settled]");
    expect(done?.textContent).toContain("Groceries");
    act(() => trigger()?.click());
    expect(clear).toHaveBeenCalledWith(row);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("leaves split bookings and select mode to the plain category", () => {
    mount(booking({ splitRole: "leg" }));
    expect(trigger()).toBeNull();
    mount(booking(), true);
    expect(trigger()).toBeNull();
    expect(host.querySelector("[data-testid=plain-category]")).not.toBeNull();
  });
});
