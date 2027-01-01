/**
 * @vitest-environment happy-dom
 */
import { act, createElement, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BudgetOutboxEntry } from "@/lib/captain/budget/budget-outbox-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  failed: vi.fn(),
  patchOnline: vi.fn(),
  entries: [] as unknown[],
}));

vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@/hooks/use-budget-copy", () => ({
  useBudgetCopy: () => ({
    categoryLabel: (c: string) => c,
    toast: { couldNotSave: "could not save" },
    miniSheet: { toastQueuedUpdate: "queued" },
  }),
}));
vi.mock("@/hooks/use-budget-custom-categories", () => ({
  useBudgetCustomCategories: () => ({ categories: [] }),
}));
vi.mock("@/hooks/use-budget-platform-overrides", () => ({
  useBudgetPlatformOverrides: () => ({ overrides: undefined }),
}));
vi.mock("@/hooks/use-budget-outbox", () => ({
  useBudgetOutboxEnabled: () => true,
}));
vi.mock("@/hooks/use-undo-stack", () => ({
  useUndoStack: () => ({ push: mocks.push }),
}));
vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError: mocks.failed }),
}));
vi.mock("@/lib/captain/toast/captain-toast", () => ({
  toast: { message: vi.fn() },
}));
vi.mock("@/lib/captain/bridge/bar-stats-query-shared", () => ({
  invalidateCaptainBarStats: vi.fn(),
}));
vi.mock("@/lib/captain/budget/budget-transactions-client-shared", async () => ({
  ...(await vi.importActual<object>(
    "@/lib/captain/budget/budget-transactions-client-shared",
  )),
  patchBudgetTransactionClient: mocks.patchOnline,
}));
// The real queue code on a queue in memory.
vi.mock("@/lib/captain/budget/budget-outbox-db", async () => {
  const entries = mocks.entries as BudgetOutboxEntry[];
  let nextId = 1;
  const queue = {
    orderBy: () => ({ toArray: async () => [...entries] }),
    toArray: async () => [...entries],
    add: async (entry: BudgetOutboxEntry) => {
      entries.push({ ...entry, id: nextId++ });
    },
    update: async (id: number, change: Partial<BudgetOutboxEntry>) => {
      const found = entries.find((entry) => entry.id === id);
      if (found) Object.assign(found, change);
    },
    delete: async (id: number) => {
      const at = entries.findIndex((entry) => entry.id === id);
      if (at >= 0) entries.splice(at, 1);
    },
  };
  return {
    ...(await vi.importActual<object>("@/lib/captain/budget/budget-outbox-db")),
    getBudgetOutboxDb: () => ({ queue }),
  };
});

import {
  type BudgetRowCategory,
  useBudgetRowCategory,
} from "@/hooks/use-budget-row-category";
import {
  createBudgetTransactionWithOutbox,
  patchBudgetTransactionWithOutbox,
  setBudgetOutboxOwner,
} from "@/lib/captain/budget/budget-outbox-client";

// Synthetic booking only.
const booking = {
  id: "00000000-0000-4000-8000-000000000001",
  date: "2026-12-03",
  payee: "Test Payee",
  amount: 10,
  flow: "expense",
  category: "Other",
  notes: null,
  accountId: null,
  importHash: null,
  importNote: null,
} as unknown as BudgetTransactionRow;

let api: BudgetRowCategory;
let host: HTMLDivElement;
let root: Root;
const mergeRow = vi.fn();

function Probe() {
  const rowCategory = useBudgetRowCategory(mergeRow, {
    person: null,
    refresh: () => {},
  });
  useEffect(() => {
    api = rowCategory;
  });
  return null;
}

const queued = () =>
  (mocks.entries as BudgetOutboxEntry[]).map((entry) => entry.operation);
const undo = () => act(() => mocks.push.mock.calls.at(-1)?.[0].undo());
const online = (value: boolean) =>
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(value);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.entries.length = 0;
  setBudgetOutboxOwner("user-a");
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(createElement(Probe)));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

describe("useBudgetRowCategory undo", () => {
  it("offline: keeps another edit that still waits to sync", async () => {
    online(false);
    const edited = await patchBudgetTransactionWithOutbox(
      booking.id,
      { amount: 20 },
      { useOutbox: true, prior: booking },
    );
    await act(() => api.save(edited, "Groceries"));
    await undo();
    expect(queued()).toEqual([
      {
        kind: "patch",
        id: booking.id,
        payload: expect.objectContaining({ amount: 20, category: "Other" }),
      },
    ]);
    expect(mergeRow).toHaveBeenLastCalledWith(
      expect.objectContaining({ amount: 20, category: "Other" }),
    );
    expect(mocks.patchOnline).not.toHaveBeenCalled();
  });

  it("offline: works on a booking that was created offline", async () => {
    online(false);
    const created = await createBudgetTransactionWithOutbox(
      {
        date: "2026-12-03",
        payee: "Test Payee",
        amount: 10,
        flow: "expense",
        category: "Other",
        accountId: "acc-a",
      },
      { useOutbox: true },
    );
    await act(() => api.save(created, "Groceries"));
    await undo();
    expect(queued()).toEqual([
      expect.objectContaining({
        kind: "create",
        payload: expect.objectContaining({ category: "Other" }),
      }),
    ]);
    expect(mergeRow).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: created.id, category: "Other" }),
    );
    expect(mocks.patchOnline).not.toHaveBeenCalled();
  });

  it("two changes offline, one undone back online: the first one syncs", async () => {
    online(false);
    await act(() => api.save(booking, "Housing"));
    await act(() => api.save({ ...booking, category: "Housing" }, "Groceries"));
    online(true);
    await undo();
    expect(queued()).toEqual([
      {
        kind: "patch",
        id: booking.id,
        payload: expect.objectContaining({ category: "Housing" }),
      },
    ]);
  });

  it("online: sends the old category to the server", async () => {
    online(true);
    mocks.patchOnline.mockImplementation(async (_id, patch) => ({
      ...booking,
      ...patch,
    }));
    await act(() => api.save(booking, "Groceries"));
    await undo();
    expect(mocks.patchOnline).toHaveBeenLastCalledWith(booking.id, {
      category: "Other",
      flow: "expense",
    });
    expect(queued()).toEqual([]);
  });
});

describe("useBudgetRowCategory clear", () => {
  it("takes the category off without a second entry to undo", async () => {
    online(false);
    const saved = { ...booking, category: "Groceries" };
    await act(() => api.clear(saved));
    expect(mergeRow).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: booking.id, category: "Other" }),
    );
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
