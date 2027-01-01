/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-budget-copy", () => ({
  useBudgetCopy: () => ({
    form: { closeAria: "Close" },
  }),
}));

import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetFooterPrimary,
  BudgetSheetFooterSplit,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function setViewport(
  width: number,
  innerHeight: number,
  vvHeight = innerHeight,
) {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: width,
  });
  Object.defineProperty(window, "innerHeight", {
    configurable: true,
    value: innerHeight,
  });
  Object.defineProperty(window, "visualViewport", {
    configurable: true,
    value: {
      height: vvHeight,
      offsetTop: 0,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
  });
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("767") ? width < 768 : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe("BudgetSheet mobile chrome and keyboard layout", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    host = null;
    document.body.innerHTML = "";
  });

  it("portals Save into the compact header on phone bottom sheets and leaves footer empty", () => {
    setViewport(390, 844, 844);
    act(() => {
      root?.render(
        <BudgetSheet open onOpenChange={vi.fn()}>
          <BudgetSheetHeader title="Log booking" subtitle="Dec 2026" />
          <BudgetSheetBody>
            <form id="tx-form">
              <input aria-label="Payee" />
            </form>
          </BudgetSheetBody>
          <BudgetSheetFooter>
            <BudgetSheetFooterSplit
              cancelLabel="Cancel"
              onCancel={vi.fn()}
              submitLabel="Save"
              formId="tx-form"
              submitTestId="tx-save"
            />
          </BudgetSheetFooter>
        </BudgetSheet>,
      );
    });

    const header = document.querySelector(".budget-sheet-header");
    const footer = document.querySelector(".budget-sheet-footer");
    const save = document.querySelector('[data-testid="tx-save"]');

    expect(save).not.toBeNull();
    expect(header?.contains(save)).toBe(true);
    expect(footer?.children.length).toBe(0);
    expect(document.body.textContent).toContain("Dec 2026");
  });

  it("compacts header and sets data-keyboard-open when phone keyboard shrinks visualViewport", () => {
    setViewport(390, 844, 420);
    act(() => {
      root?.render(
        <BudgetSheet open onOpenChange={vi.fn()}>
          <BudgetSheetHeader title="Log booking" subtitle="Dec 2026" />
          <BudgetSheetBody>
            <form id="tx-form">
              <input aria-label="Payee" />
            </form>
          </BudgetSheetBody>
          <BudgetSheetFooter>
            <BudgetSheetFooterSplit
              cancelLabel="Cancel"
              onCancel={vi.fn()}
              submitLabel="Save"
              formId="tx-form"
              submitTestId="tx-save"
            />
          </BudgetSheetFooter>
        </BudgetSheet>,
      );
    });

    const popup = document.querySelector('[data-slot="sheet-content"]');
    expect(popup?.getAttribute("data-keyboard-open")).toBe("true");
    // Subtitle hides while typing so header stays compact.
    expect(document.querySelector(".budget-sheet-subtitle")).toBeNull();
    // Save remains accessible in the top header.
    expect(document.querySelector('[data-testid="tx-save"]')).not.toBeNull();
  });

  it("keeps Cancel and Save in BudgetSheetFooter on desktop right sheets", () => {
    setViewport(1280, 900, 900);
    act(() => {
      root?.render(
        <BudgetSheet open onOpenChange={vi.fn()}>
          <BudgetSheetHeader title="Log booking" subtitle="Dec 2026" />
          <BudgetSheetBody>
            <form id="tx-form">
              <input aria-label="Payee" />
            </form>
          </BudgetSheetBody>
          <BudgetSheetFooter>
            <BudgetSheetFooterSplit
              cancelLabel="Cancel"
              onCancel={vi.fn()}
              submitLabel="Save"
              formId="tx-form"
              submitTestId="tx-save"
            />
          </BudgetSheetFooter>
        </BudgetSheet>,
      );
    });

    const footer = document.querySelector(".budget-sheet-footer");
    const save = document.querySelector('[data-testid="tx-save"]');
    expect(footer?.contains(save)).toBe(true);
    expect(footer?.textContent).toContain("Cancel");
  });

  it("keeps Cancel/Back + Save in footer on phone when keepFooterOnMobile is set", () => {
    setViewport(390, 844, 844);
    act(() => {
      root?.render(
        <BudgetSheet open onOpenChange={vi.fn()}>
          <BudgetSheetHeader title="Split booking" />
          <BudgetSheetBody>
            <form id="split-form" />
          </BudgetSheetBody>
          <BudgetSheetFooter>
            <BudgetSheetFooterSplit
              cancelLabel="Back"
              onCancel={vi.fn()}
              submitLabel="Save"
              formId="split-form"
              keepFooterOnMobile
            />
          </BudgetSheetFooter>
        </BudgetSheet>,
      );
    });

    const footer = document.querySelector(".budget-sheet-footer");
    expect(footer?.textContent).toContain("Back");
    expect(footer?.textContent).toContain("Save");
  });

  it("portals BudgetSheetFooterPrimary into the mobile header when formId is set", () => {
    setViewport(390, 844, 844);
    act(() => {
      root?.render(
        <BudgetSheet open onOpenChange={vi.fn()}>
          <BudgetSheetHeader title="Receipt" />
          <BudgetSheetBody>
            <form id="receipt-form" />
          </BudgetSheetBody>
          <BudgetSheetFooter>
            <BudgetSheetFooterPrimary
              formId="receipt-form"
              submitLabel="Confirm"
            />
          </BudgetSheetFooter>
        </BudgetSheet>,
      );
    });

    const header = document.querySelector(".budget-sheet-header");
    expect(header?.textContent).toContain("Confirm");
    expect(
      document.querySelector(".budget-sheet-footer")?.children.length,
    ).toBe(0);
  });

  it("only hides the mobile footer while keyboard is open when the header holds a submit action", () => {
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    expect(css).toContain(
      '[data-slot="sheet-content"][data-side="bottom"][data-keyboard-open="true"]:has(',
    );
    expect(css).toContain(".budget-sheet-header-action:not(:empty)");
  });
});
