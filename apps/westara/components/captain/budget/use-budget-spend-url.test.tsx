/**
 * @vitest-environment happy-dom
 */
import { act, createElement, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useBudgetSpendUrl } from "@/components/captain/budget/use-budget-spend-url";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/hooks/use-budget-custom-categories", () => ({
  useBudgetCustomCategories: () => ({ categories: [] }),
}));

const MONTH = "/budget/spend?year=2026&month=12";
const rows = [{ year: 2026, month: 12, category: "Groceries" }];
let api: ReturnType<typeof useBudgetSpendUrl>;
let host: HTMLDivElement;
let root: Root;

function Probe() {
  const url = useBudgetSpendUrl({ rows });
  useEffect(() => {
    api = url;
  });
  return null;
}

function open(href: string) {
  window.history.replaceState(null, "", href);
  act(() => root.render(createElement(Probe)));
}

const address = () =>
  `${window.location.pathname}${window.location.search}${window.location.hash}`;

beforeEach(() => {
  replace.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  window.history.replaceState(null, "", "/");
});

describe("useBudgetSpendUrl view", () => {
  it("switches the list in the address without a server round trip", () => {
    open(`${MONTH}#budget-transactions-inbox`);
    expect(api.view).toBe("categories");
    act(() => api.setView("bookings"));
    expect(address()).toBe(`${MONTH}&view=bookings#budget-transactions-inbox`);
    act(() => api.setView("categories"));
    expect(address()).toBe(MONTH);
    expect(replace).not.toHaveBeenCalled();
  });

  it("opens the bookings of a picked category", () => {
    open(MONTH);
    act(() => api.setCategoryFilter("Groceries"));
    expect(replace).toHaveBeenLastCalledWith(`${MONTH}&category=Groceries`, {
      scroll: false,
    });
  });

  it("stays in the bookings when the category is cleared", () => {
    open(`${MONTH}&category=Groceries`);
    expect(api.view).toBe("bookings");
    act(() => api.setCategoryFilter(null));
    expect(replace).toHaveBeenLastCalledWith(`${MONTH}&view=bookings`, {
      scroll: false,
    });
  });

  it("drops the category on the way back to the categories", () => {
    open(`${MONTH}&category=Groceries`);
    act(() => api.setView("categories"));
    expect(replace).toHaveBeenLastCalledWith(MONTH, { scroll: false });
  });

  it("keeps the list when the month changes", () => {
    open(`${MONTH}&view=bookings`);
    act(() => api.setMonth(11));
    expect(replace).toHaveBeenLastCalledWith(
      "/budget/spend?year=2026&month=11&view=bookings",
      { scroll: false },
    );
  });
});
