/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { act, type ReactNode, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  type BudgetBulkSelect,
  useBudgetBulkSelect,
} from "@/hooks/use-budget-bulk-select";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const bulkDelete = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  usePathname: () => "/budget/spend",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/captain/feedback/feedback-context", () => ({
  useOptionalFeedbackSheet: () => null,
}));
vi.mock("@/lib/captain/budget/budget-transactions-client-shared", () => ({
  bulkDeleteBudgetTransactionsClient: (ids: string[]) => bulkDelete(ids),
}));
vi.mock("@/lib/captain/toast/captain-toast", () => ({
  toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
}));

const messages = JSON.parse(
  readFileSync(
    path.join(path.resolve(__dirname, ".."), "messages", "en.json"),
    "utf8",
  ),
);

// Synthetic rows only.
function makeRows(n: number): BudgetTransactionRow[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    date: `2026-02-${String((i % 28) + 1).padStart(2, "0")}`,
    payee: `Test Payee ${i + 1}`,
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
    updatedAt: "2026-02-01T00:00:00.000Z",
  })) as unknown as BudgetTransactionRow[];
}

let host: HTMLDivElement;
let root: Root;
let api: BudgetBulkSelect;

type HarnessProps = {
  enabled?: boolean;
  onLeave?: () => void;
  rows: BudgetTransactionRow[];
  pageRows?: BudgetTransactionRow[];
  hasMore?: boolean;
  nextCursor?: string | null;
  loadingMore?: boolean;
  loadMore?: (o?: { keepPage?: boolean }) => Promise<void>;
  removeRows?: (ids: readonly string[]) => void;
  refresh?: () => void;
};

function Harness(p: HarnessProps): ReactNode {
  const current = useBudgetBulkSelect({
    enabled: p.enabled ?? true,
    rows: p.rows,
    pageRows: p.pageRows ?? p.rows,
    hasMore: p.hasMore ?? false,
    nextCursor: p.nextCursor ?? null,
    loadingMore: p.loadingMore ?? false,
    loadMore: p.loadMore ?? (async () => {}),
    removeRows: p.removeRows ?? (() => {}),
    refresh: p.refresh ?? (() => {}),
    onLeave: p.onLeave ?? (() => {}),
    describeRow: (row) => ({
      label: row.payee,
      date: row.date,
      amount: `${row.amount}`,
    }),
  });
  useLayoutEffect(() => {
    api = current;
  });
  return null;
}

function mount(p: HarnessProps) {
  act(() =>
    root.render(
      <NextIntlClientProvider
        locale="en"
        messages={messages}
        timeZone="Europe/Berlin"
      >
        <Harness {...p} />
      </NextIntlClientProvider>,
    ),
  );
}

/** Load-all polls for committed pages, so these tests let React schedule for real. */
async function withRealScheduling(run: () => Promise<void>) {
  const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  g.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    await run();
  } finally {
    g.IS_REACT_ACT_ENVIRONMENT = true;
  }
}

function mountNow(p: HarnessProps) {
  root.render(
    <NextIntlClientProvider
      locale="en"
      messages={messages}
      timeZone="Europe/Berlin"
    >
      <Harness {...p} />
    </NextIntlClientProvider>,
  );
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 60));

beforeEach(() => {
  bulkDelete.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("bulk delete", () => {
  it("deletes exactly the selected ids after confirm", async () => {
    const rows = makeRows(5);
    const removeRows = vi.fn();
    bulkDelete.mockImplementation(async (ids: string[]) => ids.length);
    mount({ rows, removeRows });
    act(() => api.enter());
    act(() => api.toggleRow(rows[0].id));
    act(() => api.toggleRow(rows[2].id));
    act(() => api.toggleRow(rows[4].id));
    act(() => api.requestDelete());

    expect(api.phase).toBe("confirm");
    expect(api.snapshot?.ids).toHaveLength(3);
    expect(api.snapshot?.summary.count).toBe(3);
    expect(api.snapshot?.summary.total).toBe(-30);
    expect(bulkDelete).not.toHaveBeenCalled();

    await act(async () => api.confirmDelete());

    expect(bulkDelete).toHaveBeenCalledTimes(1);
    expect(new Set(bulkDelete.mock.calls[0][0])).toEqual(
      new Set([rows[0].id, rows[2].id, rows[4].id]),
    );
    expect(removeRows).toHaveBeenCalledOnce();
    expect(new Set(removeRows.mock.calls[0][0])).toEqual(
      new Set([rows[0].id, rows[2].id, rows[4].id]),
    );
    expect(api.phase).toBe("closed");
    expect(api.selectedCount).toBe(0);
  });

  it("the confirm previews the first bookings in list order and counts the rest", () => {
    const rows = makeRows(8);
    mount({ rows });
    act(() => api.enter());
    act(() => api.selectAllMatching());
    act(() => api.requestDelete());
    expect(api.snapshot?.preview.map((r) => r.label)).toEqual([
      "Test Payee 1",
      "Test Payee 2",
      "Test Payee 3",
      "Test Payee 4",
      "Test Payee 5",
    ]);
    expect(api.snapshot?.previewMore).toBe(3);
    expect(api.snapshot?.summary.accountIds).toEqual(["acc-a"]);
  });

  it("shift-click ticks the range from the last click, in list order", () => {
    const rows = makeRows(6);
    mount({ rows });
    act(() => api.enter());
    act(() => api.toggleRow(rows[1].id));
    act(() => api.toggleRow(rows[4].id, true));
    expect([...api.selected].sort()).toEqual(
      rows
        .slice(1, 5)
        .map((r) => r.id)
        .sort(),
    );
    // shift-click an already ticked end unticks the range back to the anchor
    act(() => api.toggleRow(rows[2].id, true));
    expect(api.selected.has(rows[2].id)).toBe(false);
  });

  it("cancel deletes nothing and keeps the selection", () => {
    const rows = makeRows(3);
    mount({ rows });
    act(() => api.enter());
    act(() => api.selectAllMatching());
    act(() => api.requestDelete());
    expect(api.phase).toBe("confirm");
    act(() => api.closeDialog());
    expect(api.phase).toBe("closed");
    expect(bulkDelete).not.toHaveBeenCalled();
    expect(api.selectedCount).toBe(3);
  });

  it("does nothing when no row is selected", () => {
    mount({ rows: makeRows(3) });
    act(() => api.enter());
    act(() => api.requestDelete());
    expect(api.phase).toBe("closed");
  });

  it("header toggle selects the page and a second press clears it", () => {
    const rows = makeRows(6);
    mount({ rows, pageRows: rows.slice(0, 2) });
    act(() => api.enter());
    act(() => api.togglePage());
    expect(api.selectedCount).toBe(2);
    expect(api.pageState).toBe("all");
    expect(api.allState).toBe("some");
    act(() => api.togglePage());
    expect(api.selectedCount).toBe(0);
  });

  it("select-all across pages: the confirm shows the full count", () => {
    const rows = makeRows(130);
    mount({ rows, pageRows: rows.slice(0, 50) });
    act(() => api.enter());
    act(() => api.togglePage());
    act(() => api.selectAllMatching());
    act(() => api.requestDelete());
    expect(api.snapshot?.summary.count).toBe(130);
    expect(api.snapshot?.ids).toHaveLength(130);
  });

  it("selection never includes rows that left the filtered list", () => {
    const rows = makeRows(4);
    mount({ rows });
    act(() => api.enter());
    act(() => api.selectAllMatching());
    expect(api.selectedCount).toBe(4);
    mount({ rows: rows.slice(0, 2) });
    expect(api.selectedCount).toBe(2);
    act(() => api.requestDelete());
    expect(api.snapshot?.ids).toHaveLength(2);
  });

  it("a failed delete changes nothing in the list and shows an error", async () => {
    const rows = makeRows(3);
    const removeRows = vi.fn();
    const refresh = vi.fn();
    bulkDelete.mockRejectedValue(new Error("Could not delete transactions."));
    mount({ rows, removeRows, refresh });
    act(() => api.enter());
    act(() => api.selectAllMatching());
    act(() => api.requestDelete());
    await act(async () => api.confirmDelete());

    expect(removeRows).not.toHaveBeenCalled();
    expect(api.phase).toBe("result");
    expect(api.result?.kind).toBe("error-nothing-deleted");
    expect(api.result?.message).toBeTruthy();
    expect(api.selectedCount).toBe(3);
    expect(refresh).toHaveBeenCalled();
  });

  it("partial failure removes only what the server confirmed", async () => {
    const rows = makeRows(450);
    const removeRows = vi.fn();
    bulkDelete
      .mockImplementationOnce(async (ids: string[]) => ids.length)
      .mockRejectedValueOnce(new Error("boom"));
    mount({ rows, removeRows });
    act(() => api.enter());
    act(() => api.selectAllMatching());
    act(() => api.requestDelete());
    await act(async () => api.confirmDelete());

    expect(removeRows).toHaveBeenCalledOnce();
    expect(removeRows.mock.calls[0][0]).toHaveLength(200);
    expect(api.result?.kind).toBe("partial");
    expect(api.result?.deletedCount).toBe(200);
    expect(api.result?.remainingCount).toBe(250);
    expect(api.selectedCount).toBe(250);
  });

  it("when the server deleted fewer than sent, nothing is assumed gone and the list reloads", async () => {
    const rows = makeRows(3);
    const removeRows = vi.fn();
    const refresh = vi.fn();
    bulkDelete.mockResolvedValue(2);
    mount({ rows, removeRows, refresh });
    act(() => api.enter());
    act(() => api.selectAllMatching());
    act(() => api.requestDelete());
    await act(async () => api.confirmDelete());
    expect(removeRows).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
    expect(api.result?.kind).toBe("unverified");
  });

  it("dropping to the mobile layout while in select mode ends it and calls onLeave once", () => {
    const rows = makeRows(3);
    const onLeave = vi.fn();
    mount({ rows, onLeave });
    act(() => api.enter());
    act(() => api.toggleRow(rows[0].id));
    expect(api.active).toBe(true);
    expect(onLeave).not.toHaveBeenCalled();

    mount({ rows, onLeave, enabled: false });
    expect(api.active).toBe(false);
    expect(api.selectedCount).toBe(0);
    expect(onLeave).toHaveBeenCalledTimes(1);

    // Back to desktop and to mobile again without entering select mode: no extra call.
    mount({ rows, onLeave, enabled: true });
    mount({ rows, onLeave, enabled: false });
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it("dropping to the mobile layout after an explicit leave does not call onLeave again", () => {
    const rows = makeRows(2);
    const onLeave = vi.fn();
    mount({ rows, onLeave });
    act(() => api.enter());
    act(() => api.leave());
    expect(onLeave).toHaveBeenCalledTimes(1);
    mount({ rows, onLeave, enabled: false });
    expect(api.active).toBe(false);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it("load all past the cap pages until done, then selects every row", async () => {
    const list = {
      rows: makeRows(2),
      hasMore: true,
      cursor: "c1" as string | null,
    };
    const props = (): HarnessProps => ({
      rows: list.rows,
      hasMore: list.hasMore,
      nextCursor: list.cursor,
      loadMore,
    });
    const loadMore = vi.fn(async () => {
      list.rows = makeRows(list.rows.length + 2);
      list.cursor = list.cursor === "c1" ? "c2" : null;
      list.hasMore = list.cursor != null;
      mountNow(props());
    });
    await withRealScheduling(async () => {
      mountNow(props());
      await tick();
      api.enter();
      await tick();
      await api.startLoadAll();
      await tick();
    });
    expect(loadMore).toHaveBeenCalledTimes(2);
    expect(loadMore).toHaveBeenCalledWith({ keepPage: true });
    expect(api.loadingAll).toBe(false);
    expect(api.loadAllFailed).toBe(false);
    expect(api.selectedCount).toBe(6);
    expect(api.summary.count).toBe(6);
  });

  it("load all stops instead of looping when a page does not advance", async () => {
    const rows = makeRows(2);
    const loadMore = vi.fn(async () => {});
    await withRealScheduling(async () => {
      mountNow({ rows, hasMore: true, nextCursor: "stuck", loadMore });
      await tick();
      api.enter();
      await tick();
      await api.startLoadAll();
      await tick();
    });
    expect(loadMore).toHaveBeenCalledTimes(1);
    expect(api.loadingAll).toBe(false);
    expect(api.loadAllFailed).toBe(true);
    expect(api.selectedCount).toBe(0);
  }, 15_000);

  it("load all can be cancelled and then selects nothing", async () => {
    const list = {
      rows: makeRows(2),
      hasMore: true,
      cursor: "c1" as string | null,
    };
    const props = (): HarnessProps => ({
      rows: list.rows,
      hasMore: list.hasMore,
      nextCursor: list.cursor,
      loadMore,
    });
    const loadMore = vi.fn(async () => {
      api.cancelLoadAll();
      list.rows = makeRows(list.rows.length + 2);
      list.cursor = "c2";
      mountNow(props());
    });
    await withRealScheduling(async () => {
      mountNow(props());
      await tick();
      api.enter();
      await tick();
      await api.startLoadAll();
      await tick();
    });
    expect(loadMore).toHaveBeenCalledTimes(1);
    expect(api.loadingAll).toBe(false);
    expect(api.selectedCount).toBe(0);
  });
});
