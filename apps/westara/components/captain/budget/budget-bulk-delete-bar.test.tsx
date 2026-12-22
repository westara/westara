/**
 * @vitest-environment happy-dom
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BudgetBulkDeleteBar,
  type BudgetBulkDeleteBarProps,
} from "@/components/captain/budget/budget-bulk-delete-bar";
import type { BudgetBulkT } from "@/lib/captain/budget/budget-bulk-delete-copy-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

/** Stub translator: key plus its values, so tests see exact numbers. */
const t: BudgetBulkT = (key, values) =>
  values
    ? `${key}(${Object.entries(values)
        .map(([k, v]) => `${k}=${v}`)
        .join(",")})`
    : key;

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

function props(
  over: Partial<BudgetBulkDeleteBarProps> = {},
): BudgetBulkDeleteBarProps {
  return {
    t,
    selectedCount: 0,
    sumText: "",
    matchingCount: 3,
    pageCount: 3,
    allSelected: false,
    pageSelected: false,
    hasMore: false,
    loadingAll: false,
    loadAllFailed: false,
    onSelectAllMatching: vi.fn(),
    onLoadAll: vi.fn(),
    onCancelLoad: vi.fn(),
    onClear: vi.fn(),
    onDelete: vi.fn(),
    onDone: vi.fn(),
    ...over,
  };
}

function render(p: BudgetBulkDeleteBarProps) {
  act(() => root.render(createElement(BudgetBulkDeleteBar, p)));
}

function button(label: string): HTMLButtonElement {
  const found = [...host.querySelectorAll("button")].find((b) =>
    b.textContent?.includes(label),
  );
  if (!found) throw new Error(`no button ${label}`);
  return found as HTMLButtonElement;
}

function byTestId(id: string): HTMLElement | null {
  return host.querySelector(`[data-testid="${id}"]`);
}

describe("BudgetBulkDeleteBar", () => {
  it("empty state: hint, delete disabled, clear disabled", () => {
    render(props());
    expect(
      host.querySelector("[data-testid=budget-bulk-count]")?.textContent,
    ).toBe("nothingSelected");
    expect(button("deleteSelected").disabled).toBe(true);
    expect(button("clearSelection").disabled).toBe(true);
  });

  it("announces count and sum in a polite live region", () => {
    render(props({ selectedCount: 3, sumText: "-42,00 €" }));
    const live = host.querySelector("[data-testid=budget-bulk-count]");
    expect(live?.getAttribute("aria-live")).toBe("polite");
    expect(live?.textContent).toBe("selectedSummary(count=3,sum=-42,00 €)");
    expect(button("deleteSelected").disabled).toBe(false);
  });

  it("is a labelled region", () => {
    render(props());
    expect(host.querySelector("section")?.getAttribute("aria-label")).toBe(
      "barRegionAria",
    );
  });

  it("calls delete, clear and done", () => {
    const p = props({ selectedCount: 2, sumText: "-5 €" });
    render(p);
    act(() => button("deleteSelected").click());
    act(() => button("clearSelection").click());
    act(() => button("done").click());
    expect(p.onDelete).toHaveBeenCalledOnce();
    expect(p.onClear).toHaveBeenCalledOnce();
    expect(p.onDone).toHaveBeenCalledOnce();
  });

  it("offers select-all across pages once the page is fully ticked", () => {
    const p = props({
      selectedCount: 50,
      sumText: "-1 €",
      matchingCount: 130,
      pageCount: 50,
      pageSelected: true,
    });
    render(p);
    act(() => button("selectAllMatching(count=130)").click());
    expect(p.onSelectAllMatching).toHaveBeenCalledOnce();
  });

  it("does not offer select-all when everything is already selected", () => {
    render(
      props({
        selectedCount: 130,
        matchingCount: 130,
        pageCount: 50,
        pageSelected: true,
        allSelected: true,
      }),
    );
    expect(host.textContent).not.toContain("selectAllMatching");
    expect(host.textContent).toContain("allSelectedNote(count=130)");
  });

  it("past the list cap it offers to load all, shows progress, and can stop", () => {
    const p = props({
      selectedCount: 500,
      sumText: "-1 €",
      matchingCount: 500,
      pageCount: 50,
      hasMore: true,
    });
    render(p);
    act(() => button("loadAllAndSelect").click());
    expect(p.onLoadAll).toHaveBeenCalledOnce();

    const loading = props({ ...p, loadingAll: true, matchingCount: 1000 });
    render(loading);
    expect(host.textContent).toContain("loadingAll(count=1000)");
    expect(host.textContent).not.toContain("loadAllAndSelect");
    expect(button("deleteSelected").disabled).toBe(true);
    act(() => button("cancelLoad").click());
    expect(loading.onCancelLoad).toHaveBeenCalledOnce();
  });

  it("shows an alert when loading everything failed", () => {
    render(props({ loadAllFailed: true }));
    expect(host.querySelector("[role=alert]")?.textContent).toBe(
      "loadAllFailed",
    );
  });

  it("offers Konto ändern for a selection and disables it above 500", () => {
    const onMove = vi.fn();
    render(props({ selectedCount: 2, sumText: "-5,00 €", onMove }));
    const open = byTestId("budget-bulk-move-open") as HTMLButtonElement;
    expect(open.disabled).toBe(false);
    act(() => open.click());
    expect(onMove).toHaveBeenCalledOnce();

    render(props({ selectedCount: 501, onMove, moveTooMany: true }));
    expect(
      (byTestId("budget-bulk-move-open") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(byTestId("budget-bulk-move-too-many")?.textContent).toBe(
      "moveTooMany",
    );
  });

  it("hides Konto ändern when no move handler is given", () => {
    render(props({ selectedCount: 2 }));
    expect(byTestId("budget-bulk-move-open")).toBeNull();
  });
});
