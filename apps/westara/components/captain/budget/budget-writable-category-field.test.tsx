/**
 * @vitest-environment happy-dom
 */
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BudgetWritableCategoryField } from "@/components/captain/budget/budget-writable-category-field";
import type { BudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetCategoryOption } from "@/lib/captain/budget/budget-categories-shared";
import { resetBudgetCategoryRecentsForTests } from "@/lib/captain/budget/budget-category-picker-recents";

vi.mock("next-intl", () => ({
  useTranslations: () => {
    const t = (key: string) => key;
    t.has = () => true;
    return t;
  },
}));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const options: BudgetCategoryOption[] = [
  {
    value: "Groceries",
    defaultKind: "variable",
    defaultRecurrence: "monthly",
    hint: "",
  },
];

const copy = {
  form: {
    createCustomCategory: "Create custom category…",
    customCategoryName: "Custom category name",
    customCategoryPlaceholder: "Add here…",
    customCategoryHint:
      "Saved for your lists and shows up in budget, actuals, and rules",
  },
  categoryLabel: (value: string) => value,
  categoryPickerMeta: () => "",
  entryKindLabel: () => "",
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
  act(() => {
    root.unmount();
  });
  host.remove();
});

function keydown(target: HTMLElement, key: string) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true });
  act(() => {
    target.dispatchEvent(event);
  });
}

function renderField() {
  const stored: string[] = [];
  function Harness() {
    const [category, setCategory] = useState("Groceries");
    return createElement(
      "div",
      null,
      createElement(
        "button",
        {
          id: "replace-category",
          type: "button",
          onClick: () => setCategory("Groceries"),
        },
        "Replace",
      ),
      createElement(BudgetWritableCategoryField, {
        id: "tx-category",
        category,
        ariaLabel: "Category",
        options,
        copy,
        onCategoryChange: (next) => {
          stored.push(next);
          setCategory(next);
        },
      }),
    );
  }
  act(() => {
    root.render(createElement(Harness));
  });
  return stored;
}

function openCreateAndType(stored: string[]) {
  const button = document.getElementById("tx-category");
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error("category trigger missing");
  }
  keydown(button, "ArrowDown");
  const create = [...document.querySelectorAll("[role='option']")].find(
    (node) => node.textContent?.includes("Create custom category"),
  );
  act(() => {
    create?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  expect(stored.at(-1)).toBe("");
  const name = document.getElementById("tx-category-name");
  if (!(name instanceof HTMLInputElement)) {
    throw new Error("custom name field missing");
  }
  const proto = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  );
  act(() => {
    proto?.set?.call(name, "  Café  ");
    name.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("BudgetWritableCategoryField", () => {
  it("emits the typed name and never the create sentinel", () => {
    const stored = renderField();
    openCreateAndType(stored);
    expect(stored.join(" ")).not.toContain("__custom__");
    expect(stored.at(-1)).toBe("Café");
    expect(document.getElementById("tx-category-name")).toBeTruthy();
    expect(host.textContent).toContain(
      "Saved for your lists and shows up in budget, actuals, and rules",
    );
  });

  it("closes the name field when another category replaces the draft", () => {
    const stored = renderField();
    openCreateAndType(stored);
    const replace = document.getElementById("replace-category");
    act(() => {
      replace?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(document.getElementById("tx-category-name")).toBeNull();
    expect(stored.join(" ")).not.toContain("__custom__");
  });
});
