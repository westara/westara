/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BudgetInboxDesktopTable,
  type BudgetInboxSelection,
} from "@/components/captain/budget/budget-inbox-desktop-table";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/hooks/use-format-base-money", () => ({
  useFormatBaseMoney: () => ({
    formatLocale: "de-DE",
    flowActual: (amount: number, flow: string) =>
      `${flow === "expense" ? "-" : "+"}${amount.toFixed(2)} €`,
    signed: (n: number) => `${n.toFixed(2)} €`,
  }),
}));
vi.mock("@/components/captain/budget/booking-merchant-mark", () => ({
  BookingMerchantMark: () => null,
}));
vi.mock("@/components/captain/budget/budget-import-source-cell", () => ({
  BudgetImportSourceCell: () => null,
}));
vi.mock("@/components/captain/budget/budget-inbox-category-cell", () => ({
  BudgetInboxCategoryCellView: () => null,
}));

// Synthetic rows only.
function rows(n: number): BudgetTransactionRow[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    date: `2026-02-0${i + 1}`,
    payee: `Test Payee ${i + 1}`,
    amount: 10 + i,
    flow: "expense",
    category: "Groceries",
    notes: null,
    accountId: "acc-a",
    statementId: null,
    importHash: null,
    importNote: null,
    cleared: false,
    transferPairId: null,
    createdAt: "2026-02-01T00:00:00.000Z",
    updatedAt: "2026-02-01T00:00:00.000Z",
  })) as unknown as BudgetTransactionRow[];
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

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function mount(
  list: BudgetTransactionRow[],
  selection: BudgetInboxSelection | null,
  onEdit = vi.fn(),
) {
  act(() =>
    root.render(
      createElement(BudgetInboxDesktopTable, {
        pageRows: list,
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
        selection,
      }),
    ),
  );
  return onEdit;
}

function selection(over: Partial<BudgetInboxSelection> = {}) {
  return {
    selected: new Set<string>(),
    pageState: "none",
    onToggleRow: vi.fn(),
    onTogglePage: vi.fn(),
    selectPageAria: "Select all shown",
    selectRowAria: (l: string, d: string, a: string) =>
      `Select ${l}, ${d}, ${a}`,
    ...over,
  } as BudgetInboxSelection;
}

describe("BudgetInboxDesktopTable selection", () => {
  it("has no checkboxes outside select mode and a row click edits", () => {
    const list = rows(2);
    const onEdit = mount(list, null);
    expect(host.querySelectorAll("input[type=checkbox]")).toHaveLength(0);
    act(() => host.querySelector<HTMLElement>("tbody tr")?.click());
    expect(onEdit).toHaveBeenCalledWith(list[0]);
  });

  it("in select mode every row has a named checkbox and a header checkbox", () => {
    const list = rows(3);
    mount(list, selection());
    const boxes = host.querySelectorAll<HTMLInputElement>(
      "input[type=checkbox]",
    );
    expect(boxes).toHaveLength(4);
    expect(boxes[0].getAttribute("aria-label")).toBe("Select all shown");
    const names = [...boxes].slice(1).map((b) => b.getAttribute("aria-label"));
    expect(names[0]).toContain("Select Test Payee");
    expect(names[0]).toContain("€");
    expect(new Set(names).size).toBe(3);
  });

  it("clicking a checkbox toggles that row only and never opens the editor", () => {
    const list = rows(2);
    const sel = selection();
    const onEdit = mount(list, sel);
    const box = host.querySelectorAll<HTMLInputElement>(
      "tbody input[type=checkbox]",
    )[1];
    act(() => box.click());
    expect(sel.onToggleRow).toHaveBeenCalledOnce();
    expect(sel.onToggleRow).toHaveBeenCalledWith(list[1].id, false);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("a row click or Enter/Space on the row toggles instead of editing", () => {
    const list = rows(2);
    const sel = selection();
    const onEdit = mount(list, sel);
    const tr = host.querySelector<HTMLElement>("tbody tr");
    act(() => tr?.click());
    act(() => {
      tr?.dispatchEvent(
        new KeyboardEvent("keydown", { key: " ", bubbles: true }),
      );
    });
    expect(sel.onToggleRow).toHaveBeenCalledTimes(2);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("reflects selected rows and the header tri-state", () => {
    const list = rows(3);
    mount(
      list,
      selection({ selected: new Set([list[0].id]), pageState: "some" }),
    );
    const boxes = host.querySelectorAll<HTMLInputElement>(
      "input[type=checkbox]",
    );
    expect(boxes[0].indeterminate).toBe(true);
    expect(boxes[1].checked).toBe(true);
    expect(boxes[2].checked).toBe(false);
  });

  it("the header checkbox toggles the page", () => {
    const sel = selection();
    mount(rows(2), sel);
    act(() => host.querySelector<HTMLInputElement>("thead input")?.click());
    expect(sel.onTogglePage).toHaveBeenCalledOnce();
  });
});

describe("BudgetInboxDesktopTable bank details", () => {
  it("opens the bank's text under the row without opening the editor", () => {
    const [base] = rows(1);
    const row = {
      ...base,
      payee: "Musterkopf GmbH\nRechnung 2026-118, Kundennummer 40017",
      importHash: "bankcsv:ref:1",
      importNote: "Import 12/2026",
    } as BudgetTransactionRow;
    const onEdit = mount([row], null);
    const arrow = host.querySelector<HTMLButtonElement>(
      "button[aria-expanded]",
    );
    expect(arrow?.getAttribute("aria-label")).toBe(
      "Bank details for Musterkopf",
    );
    expect(host.querySelector("dl")).toBeNull();
    act(() => arrow?.click());
    expect(arrow?.getAttribute("aria-expanded")).toBe("true");
    const details = host.querySelector("dl");
    expect(details?.id).toBe(arrow?.getAttribute("aria-controls"));
    expect(details?.textContent).toContain("Musterkopf GmbH");
    expect(details?.textContent).toContain("Kundennummer 40017");
    expect(details?.textContent).toContain("Import 12/2026");
    act(() => arrow?.click());
    expect(host.querySelector("dl")).toBeNull();
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("has no arrow when there is nothing more to show", () => {
    mount(rows(2), null);
    expect(host.querySelector("button[aria-expanded]")).toBeNull();
  });
});
