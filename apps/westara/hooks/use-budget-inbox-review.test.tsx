/**
 * @vitest-environment happy-dom
 */
import { act, createElement, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useBudgetInboxReview } from "@/hooks/use-budget-inbox-review";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type Args = Parameters<typeof useBudgetInboxReview>[0];
let api: ReturnType<typeof useBudgetInboxReview>;
let host: HTMLDivElement;
let root: Root;

// Synthetic rows only.
function booking(id: string, category: string): BudgetTransactionRow {
  return {
    id,
    date: "2026-12-03",
    payee: `Test Payee ${id}`,
    amount: 10,
    flow: "expense",
    category,
    accountId: "acc-a",
    importHash: null,
    cleared: false,
  } as unknown as BudgetTransactionRow;
}

function Probe(args: Args) {
  const review = useBudgetInboxReview(args);
  useEffect(() => {
    api = review;
  });
  return null;
}

function show(over: Partial<Args> = {}) {
  act(() =>
    root.render(
      createElement(Probe, {
        rows: [booking("a", "Other"), booking("b", "Groceries")],
        partial: false,
        accountId: null,
        filtered: false,
        searching: false,
        ...over,
      }),
    ),
  );
}

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("useBudgetInboxReview", () => {
  it("opens on the bookings without a category", () => {
    show();
    expect(api.count).toBe(1);
    expect(api.active).toBe(true);
    expect(api.listCategory).toBe("Other");
  });

  it("opens on all bookings when nothing is left to do", () => {
    show({ rows: [booking("b", "Groceries")] });
    expect(api.active).toBe(false);
    expect(api.listCategory).toBeUndefined();
  });

  it("stays on the list once the last booking has a category", () => {
    show();
    show({ rows: [booking("a", "Rent"), booking("b", "Groceries")] });
    expect(api.count).toBe(0);
    expect(api.active).toBe(true);
  });

  it("steps aside for a filter and for a search", () => {
    show({ filtered: true });
    expect(api.offered).toBe(false);
    expect(api.active).toBe(false);
    show({ searching: true });
    expect(api.offered).toBe(true);
    expect(api.active).toBe(false);
  });

  it("gives no count for a year that is only loaded in part", () => {
    show({ partial: true });
    expect(api.count).toBeNull();
    expect(api.active).toBe(false);
    act(() => api.setChoice("review"));
    expect(api.active).toBe(true);
  });

  it("counts only the chosen account", () => {
    show({ accountId: "acc-b" });
    expect(api.count).toBe(0);
  });

  it("keeps a booking that just got a category until the list reopens", () => {
    show();
    act(() => api.note(booking("a", "Groceries")));
    expect([...api.kept.keys()]).toEqual(["a"]);
    act(() => api.setChoice("all"));
    expect(api.kept.size).toBe(0);
    act(() => api.setChoice("review"));
    expect(api.kept.size).toBe(0);
  });

  it("opens the booking again after an undo, and forgets a deleted one", () => {
    show();
    act(() => api.note(booking("a", "Groceries")));
    act(() => api.note(booking("a", "Other")));
    expect(api.kept.size).toBe(0);
    act(() => api.note(booking("a", "Groceries")));
    act(() => api.forget(new Set(["a"])));
    expect(api.kept.size).toBe(0);
  });

  it("counts every booking of the list for All", () => {
    show();
    expect(api.total).toBe(2);
    show({ partial: true });
    expect(api.total).toBeNull();
  });
});
