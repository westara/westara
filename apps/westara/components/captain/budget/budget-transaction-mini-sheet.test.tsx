/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type SaveSplit = (
  row: BudgetTransactionRow,
  group?: { legs: readonly BudgetTransactionRow[] },
) => void;

const { split } = vi.hoisted(() => ({
  split: { onSaved: null as SaveSplit | null },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/budget/spend",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/hooks/use-undo-stack", () => ({
  useUndoStack: () => ({ push: vi.fn() }),
}));
vi.mock("@/hooks/use-budget-transaction-split", () => ({
  useBudgetTransactionSplit: (input: { onSaved: SaveSplit }) => {
    split.onSaved = input.onSaved;
    return {
      alreadySplit: false,
      canStartSplit: false,
      splitMode: false,
      splitParts: [],
      fieldsFrozen: false,
      savingSplit: false,
      splitHydrated: false,
    };
  },
}));

import { BudgetTransactionMiniSheet } from "@/components/captain/budget/budget-transaction-mini-sheet";
import { CAPTAIN_BAR_STATS_QUERY_KEY } from "@/lib/captain/bridge/bar-stats-query-shared";

const messages = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../messages/de.json"), "utf8"),
) as Record<string, unknown>;

// Synthetic rows only.
const row = {
  id: "00000000-0000-4000-8000-000000000001",
  date: "2026-02-03",
  payee: "Test Payee",
  amount: 10,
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
} as unknown as BudgetTransactionRow;
const legs = [
  { ...row, id: "00000000-0000-4000-8000-000000000002", amount: 4 },
  { ...row, id: "00000000-0000-4000-8000-000000000003", amount: 6 },
];

let root: Root | null = null;
let queryClient: QueryClient;
const onSaved = vi.fn();
const onDelete = vi.fn();
const onOpenChange = vi.fn();

const byTestId = (id: string) =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

beforeEach(async () => {
  vi.clearAllMocks();
  split.onSaved = null;
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json({})));
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(
      <NextIntlClientProvider
        locale="de"
        messages={messages}
        timeZone="Europe/Berlin"
      >
        <QueryClientProvider client={queryClient}>
          <BudgetTransactionMiniSheet
            open
            mode="edit"
            year={2026}
            month={2}
            transaction={row}
            onOpenChange={onOpenChange}
            onSaved={onSaved}
            onDelete={onDelete}
          />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    );
  });
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("BudgetTransactionMiniSheet", () => {
  it("hands the list the parts of a split and refreshes the top total", () => {
    const refreshTotal = vi.spyOn(queryClient, "invalidateQueries");
    act(() => split.onSaved?.(row, { legs }));
    expect(onSaved).toHaveBeenCalledWith(row, { legs });
    expect(refreshTotal).toHaveBeenCalledWith({
      queryKey: CAPTAIN_BAR_STATS_QUERY_KEY,
    });
  });

  it("offers a copy and a delete, and closes after the delete", () => {
    expect(byTestId("budget-tx-duplicate")).not.toBeNull();
    act(() => byTestId("budget-tx-delete")?.click());
    expect(onDelete).toHaveBeenCalledWith(row);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
