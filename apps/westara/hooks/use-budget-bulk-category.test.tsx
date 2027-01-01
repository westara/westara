/**
 * @vitest-environment happy-dom
 */
import { act, createElement, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  send: vi.fn(async (_items: unknown) => {}),
  push: vi.fn(),
  failed: vi.fn(),
}));

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@/hooks/use-budget-copy", () => ({
  useBudgetCopy: () => ({
    categoryLabel: (c: string) => c,
    toast: { couldNotSave: "could not save" },
  }),
}));
vi.mock("@/hooks/use-undo-stack", () => ({
  useUndoStack: () => ({ push: mocks.push }),
}));
vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError: mocks.failed }),
}));
vi.mock("@/lib/captain/bridge/bar-stats-query-shared", () => ({
  invalidateCaptainBarStats: vi.fn(),
}));
vi.mock("@/lib/captain/budget/budget-transactions-client-shared", () => ({
  categorizeBudgetTransactionsClient: mocks.send,
}));

import { useBudgetBulkCategory } from "@/hooks/use-budget-bulk-category";

// Synthetic rows only.
const booking = (id: string, category: string, flow = "expense") =>
  ({ id, category, flow, payee: "Test Payee" }) as BudgetTransactionRow;

let api: ReturnType<typeof useBudgetBulkCategory>;
let host: HTMLDivElement;
let root: Root;
const mergeRows = vi.fn();
const clearSelection = vi.fn();

function Probe({ rows }: { rows: BudgetTransactionRow[] }) {
  const bulk = useBudgetBulkCategory({
    rows,
    selected: new Set(rows.map((row) => row.id)),
    mergeRows,
    clearSelection,
  });
  useEffect(() => {
    api = bulk;
  });
  return null;
}
const show = (rows: BudgetTransactionRow[]) =>
  act(() => root.render(createElement(Probe, { rows })));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.send.mockResolvedValue(undefined);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("useBudgetBulkCategory", () => {
  it("sends only what changes, and undo restores each old category", async () => {
    show([
      booking("a", "Other"),
      booking("b", "Rent"),
      booking("c", "Groceries"),
    ]);
    await act(() => api.apply("Groceries"));
    expect(mocks.send).toHaveBeenLastCalledWith([
      { id: "a", category: "Groceries" },
      { id: "b", category: "Groceries" },
    ]);
    expect(clearSelection).toHaveBeenCalledOnce();
    await act(() => mocks.push.mock.calls[0]?.[0].undo());
    expect(mocks.send).toHaveBeenLastCalledWith([
      { id: "a", category: "Other" },
      { id: "b", category: "Rent" },
    ]);
  });

  it("waits while income and spending are both selected", async () => {
    show([booking("a", "Other"), booking("b", "Other", "income")]);
    expect(api.flow).toBeNull();
    expect(api.blocked).toBe("bulkMixed");
    await act(() => api.apply("Groceries"));
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("waits while a selected booking has not synced yet", async () => {
    show([booking("a", "Other"), booking("temp-b", "Other")]);
    expect(api.blocked).toBe("bulkSyncing");
    await act(() => api.apply("Groceries"));
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.failed).not.toHaveBeenCalled();
  });

  it("keeps the selection and changes nothing on screen when saving fails", async () => {
    mocks.send.mockRejectedValue(new Error("offline"));
    show([booking("a", "Other")]);
    await act(() => api.apply("Groceries"));
    expect(mocks.failed).toHaveBeenCalledOnce();
    expect(mergeRows).not.toHaveBeenCalled();
    expect(clearSelection).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
