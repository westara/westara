/**
 * @vitest-environment happy-dom
 */
import { act, createElement, type FormEvent, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { BudgetCategorySelectView } from "@/components/captain/budget/budget-category-select";
import type { BudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetCategoryOption } from "@/lib/captain/budget/budget-categories-shared";
import {
  resetBudgetCategoryRecentsForTests,
  writeBudgetCategoryRecents,
} from "@/lib/captain/budget/budget-category-picker-recents";
import {
  BUDGET_CATEGORY_RECENTS_KEY,
  type BudgetCategoryRecentEntry,
} from "@/lib/captain/budget/budget-category-picker-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const labels = {
  searchPlaceholder: "Kategorie suchen",
  searchAria: "Kategorie suchen",
  suggestion: "Vorschlag",
  empty: "Keine passende Kategorie",
  clear: "Suche löschen",
  recent: "Zuletzt verwendet",
  create: "Kategorie anlegen",
  ungrouped: "Ohne Art",
  close: "Schließen",
};

const names: Record<string, string> = {
  Utilities: "Nebenkosten",
  Rent: "Miete",
  Groceries: "Lebensmittel",
};

const options: BudgetCategoryOption[] = [
  {
    value: "Utilities",
    defaultKind: "fixed",
    defaultRecurrence: "monthly",
    hint: "",
  },
  {
    value: "Rent",
    defaultKind: "fixed",
    defaultRecurrence: "monthly",
    hint: "",
  },
  {
    value: "Groceries",
    defaultKind: "variable",
    defaultRecurrence: "monthly",
    hint: "",
  },
];

const copy = {
  categoryLabel: (value: string) => names[value] ?? value,
  categoryPickerMeta: () => "",
  entryKindLabel: (kind: string) => kind,
} as unknown as BudgetCopy;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  resetBudgetCategoryRecentsForTests();
  localStorage.clear();
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: 1200,
  });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  resetBudgetCategoryRecentsForTests();
  localStorage.clear();
});

function keydown(target: Element, key: string) {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

function setInputValue(input: HTMLInputElement, value: string) {
  const proto = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  );
  act(() => {
    proto?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function renderPicker(props?: {
  suggestionValue?: string;
  trailing?: boolean;
  onValueChange?: (value: string) => void;
  onSubmit?: (event: FormEvent) => void;
}) {
  const chosen: string[] = [];
  function Harness() {
    const [value, setValue] = useState("Rent");
    return createElement(
      "form",
      {
        onSubmit: (event: FormEvent) => {
          event.preventDefault();
          props?.onSubmit?.(event);
        },
      },
      createElement(BudgetCategorySelectView, {
        id: "tx-category",
        value,
        ariaLabel: "Kategorie",
        options,
        copy,
        flow: "expense",
        labels,
        suggestionValue: props?.suggestionValue,
        trailingOptions: props?.trailing
          ? [{ value: "__custom__", label: "Eigene Kategorie anlegen…" }]
          : [],
        onValueChange: (next) => {
          chosen.push(next);
          setValue(next);
          props?.onValueChange?.(next);
        },
      }),
    );
  }
  act(() => {
    root.render(createElement(Harness));
  });
  return { chosen };
}

function trigger(): HTMLButtonElement {
  const button = document.getElementById("tx-category");
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error("category trigger missing");
  }
  return button;
}

function search(): HTMLInputElement {
  const input = document.querySelector(
    "[data-testid='budget-category-search']",
  );
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("category search missing");
  }
  return input;
}

function optionNames(): string[] {
  return [...document.querySelectorAll("[role='option']")].map(
    (node) => node.textContent?.trim() ?? "",
  );
}

describe("BudgetCategorySelectView", () => {
  it("keeps a button id and filters from the closed trigger", () => {
    renderPicker();
    const button = trigger();
    expect(button.getAttribute("role")).toBe("combobox");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-autocomplete")).toBe("list");
    expect(
      document.querySelector("[role='combobox'] input, input[role='combobox']"),
    ).toBeNull();

    keydown(button, "n");
    const input = search();
    expect(input.getAttribute("role")).toBe("combobox");
    expect(input.getAttribute("aria-expanded")).toBe("true");
    expect(input.getAttribute("aria-controls")).toBeTruthy();
    expect(input.getAttribute("aria-activedescendant")).toBeTruthy();
    expect(input.value).toBe("n");
    expect(button.getAttribute("role")).toBeNull();
    setInputValue(input, "neben");
    expect(optionNames()).toEqual(["Nebenkosten"]);
  });

  it("selects with Enter and does not submit the form", () => {
    let submitted = 0;
    const { chosen } = renderPicker({
      onSubmit: () => {
        submitted += 1;
      },
    });
    keydown(trigger(), "ArrowDown");
    const input = search();
    setInputValue(input, "neben");
    expect(optionNames()).toEqual(["Nebenkosten"]);
    const entered = keydown(input, "Enter");
    expect(entered.defaultPrevented).toBe(true);
    expect(chosen).toEqual(["Utilities"]);
    expect(submitted).toBe(0);
    expect(document.querySelector("[role='listbox']")).toBeNull();
    const stored = JSON.parse(
      localStorage.getItem(BUDGET_CATEGORY_RECENTS_KEY) ?? "[]",
    ) as BudgetCategoryRecentEntry[];
    expect(stored[0]).toEqual({ value: "Utilities", flow: "expense" });
  });

  it("shows the suggestion chip and the recent heading", () => {
    writeBudgetCategoryRecents([{ value: "Rent", flow: "expense" }]);
    renderPicker({ suggestionValue: "Utilities" });
    keydown(trigger(), "ArrowDown");
    const namesInOrder = optionNames();
    expect(namesInOrder[0]).toContain("Nebenkosten");
    expect(namesInOrder[0]).toContain("Vorschlag");
    expect(document.body.textContent).toContain("Zuletzt verwendet");
    expect(namesInOrder.filter((name) => name.includes("Miete"))).toHaveLength(
      1,
    );
  });

  it("offers Kategorie anlegen only for an empty match when create exists", () => {
    renderPicker({ trailing: true });
    keydown(trigger(), "ArrowDown");
    expect(
      optionNames().some((name) => name.includes("Eigene Kategorie anlegen")),
    ).toBe(true);
    setInputValue(search(), "zzz");
    expect(optionNames()).toEqual(["Kategorie anlegen"]);
    const create = document.querySelector("[role='option']");
    act(() => {
      create?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const stored = localStorage.getItem(BUDGET_CATEGORY_RECENTS_KEY);
    expect(stored ?? "").not.toContain("__custom__");
  });

  it("opens a bottom sheet on a narrow viewport", () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: 375,
    });
    renderPicker();
    keydown(trigger(), "ArrowDown");
    expect(
      document.querySelector("[data-testid='budget-category-sheet']"),
    ).toBeTruthy();
    expect(search().className).toContain("h-12");
  });

  it("closes on Escape", () => {
    renderPicker();
    keydown(trigger(), "ArrowDown");
    expect(search().getAttribute("aria-expanded")).toBe("true");
    keydown(search(), "Escape");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(
      document.querySelector("[data-testid='budget-category-search']"),
    ).toBeNull();
  });
});
