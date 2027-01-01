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

const params = vi.hoisted(() => ({ current: new URLSearchParams() }));
const fetchPage = vi.hoisted(() => vi.fn());

function copyStub(): unknown {
  const fn = () => proxy;
  const proxy: object = new Proxy(fn, {
    get(_target, prop) {
      if (prop === "then") return undefined;
      if (prop === Symbol.toPrimitive) return () => "";
      if (prop === "length") return 0;
      return proxy;
    },
    apply() {
      return proxy;
    },
  });
  return proxy;
}

vi.mock("next/navigation", () => ({
  usePathname: () => "/budget/spend",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => params.current,
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, values?: { count?: number }) =>
    values?.count == null ? key : `${key} ${values.count}`,
}));

vi.mock("@/hooks/use-budget-copy", () => ({
  useBudgetCopy: () => copyStub(),
}));

vi.mock("@/hooks/use-family-wealth-copy", () => ({
  useFamilyWealthCopy: () => copyStub(),
}));

vi.mock("@/hooks/use-format-base-money", () => ({
  useFormatBaseMoney: () => ({
    signed: () => "0",
    formatLocale: "de-DE",
    currency: "EUR",
  }),
}));

vi.mock("@/hooks/use-undo-stack", () => ({
  useUndoStack: () => ({ push: vi.fn() }),
}));

vi.mock("@/hooks/use-budget-outbox", () => ({
  useBudgetOutboxEnabled: () => false,
}));

vi.mock("@/hooks/use-captain-error-toast", () => ({
  useCaptainErrorToast: () => ({ toastCaptainError: vi.fn() }),
}));

vi.mock("@/lib/captain/accounts/accounts-client-shared", () => ({
  fetchAccountsSettingsClient: async () => [],
}));

vi.mock("@/lib/captain/toast/captain-toast", () => ({
  toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() },
}));

vi.mock("@/lib/captain/budget/budget-transactions-client-shared", () => ({
  fetchBudgetTransactionsPage: (filters: unknown) => fetchPage(filters),
  createBudgetTransactionClient: vi.fn(),
}));

import { useBudgetTransactionInbox } from "@/hooks/use-budget-transaction-inbox";

const NO_ROWS: BudgetTransactionRow[] = [];

type InboxApi = {
  searchQuery: string;
  setSearchQuery: (value: string) => void;
  loadMoreYearTransactions: () => Promise<void>;
  hasMore: boolean;
  searchLoading: boolean;
};

let api: InboxApi | null = null;

function tx(id: string, date: string): BudgetTransactionRow {
  return {
    id,
    date,
    payee: "Typora",
    amount: 12,
    flow: "expense",
    category: "Other",
    notes: null,
    accountId: null,
    statementId: null,
    importHash: null,
    importNote: null,
    cleared: false,
    transferPairId: null,
    createdAt: `${date}T12:00:00.000Z`,
    updatedAt: `${date}T12:00:00.000Z`,
  };
}

function Probe({ year }: { year: number }) {
  const inbox = useBudgetTransactionInbox({
    initialRows: NO_ROWS,
    year,
    month: "all",
  });
  useEffect(() => {
    api = inbox;
  });
  return null;
}

describe("useBudgetTransactionInbox Year-All search", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    params.current = new URLSearchParams();
    api = null;
    fetchPage.mockReset();
    fetchPage.mockResolvedValue({
      rows: [],
      hasMore: false,
      nextCursor: null,
    });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("keeps every letter when the period changes mid-typing", async () => {
    await act(async () => {
      root.render(createElement(Probe, { year: 2026 }));
    });
    const word = "typora";
    for (let index = 0; index < word.length; index++) {
      const current = api?.searchQuery ?? "";
      await act(async () => {
        api?.setSearchQuery(current + word[index]);
      });
      if (index === 0) {
        expect(api?.searchQuery).toBe("t");
        await act(async () => {
          root.render(createElement(Probe, { year: 2025 }));
        });
        expect(api?.searchQuery).toBe("t");
      }
    }
    expect(api?.searchQuery).toBe("typora");
  });

  it("sends search and the cursor when loading older Year-All matches", async () => {
    params.current = new URLSearchParams("search=typora");
    fetchPage
      .mockResolvedValueOnce({
        rows: [tx("april", "2026-04-17")],
        hasMore: true,
        nextCursor: "cursor-1",
      })
      .mockResolvedValueOnce({
        rows: [tx("jan", "2026-01-20")],
        hasMore: false,
        nextCursor: null,
      });

    await act(async () => {
      root.render(createElement(Probe, { year: 2026 }));
    });
    await act(async () => {
      await vi.waitFor(() => {
        if (!api || api.searchLoading || !api.hasMore) {
          throw new Error("search not ready");
        }
      });
    });

    await act(async () => {
      await api?.loadMoreYearTransactions();
    });

    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage.mock.calls[0]?.[0]).toMatchObject({
      year: 2026,
      search: "typora",
    });
    expect(fetchPage.mock.calls[0]?.[0].cursor).toBeUndefined();
    expect(fetchPage.mock.calls[1]?.[0]).toMatchObject({
      year: 2026,
      search: "typora",
      cursor: "cursor-1",
    });
  });
});

type PagingApi = {
  pageRows: BudgetTransactionRow[];
  showPagination: boolean;
  dayGroups: { date: string; rows: BudgetTransactionRow[] }[] | null;
};

let paging: PagingApi | null = null;

function PagingProbe({
  rows,
  month,
}: {
  rows: BudgetTransactionRow[];
  month: number | "all";
}) {
  const inbox = useBudgetTransactionInbox({
    initialRows: rows,
    year: 2026,
    month,
  });
  useEffect(() => {
    paging = inbox;
  });
  return null;
}

describe("useBudgetTransactionInbox paging", () => {
  let root: Root;
  let host: HTMLDivElement;
  // 30 bookings over 10 days of December: more than one 25-row page.
  const december = Array.from({ length: 30 }, (_, index) =>
    tx(`d${index}`, `2026-12-${String(10 - (index % 10)).padStart(2, "0")}`),
  );

  beforeEach(() => {
    params.current = new URLSearchParams();
    paging = null;
    fetchPage.mockReset();
    fetchPage.mockResolvedValue({ rows: [], hasMore: false, nextCursor: null });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("lists every booking of a month under its day, with no pager", async () => {
    await act(async () => {
      root.render(createElement(PagingProbe, { rows: december, month: 12 }));
    });
    expect(paging?.pageRows).toHaveLength(30);
    expect(paging?.showPagination).toBe(false);
    expect(paging?.dayGroups?.map((group) => group.date)).toEqual([
      "2026-12-10",
      "2026-12-09",
      "2026-12-08",
      "2026-12-07",
      "2026-12-06",
      "2026-12-05",
      "2026-12-04",
      "2026-12-03",
      "2026-12-02",
      "2026-12-01",
    ]);
    expect(
      paging?.dayGroups?.reduce((sum, group) => sum + group.rows.length, 0),
    ).toBe(30);
  });

  it("keeps the 25-row pager in the year view", async () => {
    await act(async () => {
      root.render(createElement(PagingProbe, { rows: december, month: "all" }));
    });
    expect(paging?.pageRows).toHaveLength(25);
    expect(paging?.showPagination).toBe(true);
  });
});

type ReviewApi = Pick<
  ReturnType<typeof useBudgetTransactionInbox>,
  "pageRows" | "liveSummary" | "review" | "mergeRow" | "toggleSort"
>;
let list: ReviewApi;

function ReviewProbe({ month }: { month: number | "all" }) {
  const inbox = useBudgetTransactionInbox({
    initialRows: REVIEW_ROWS,
    year: 2026,
    month,
  });
  useEffect(() => {
    list = inbox;
  });
  return null;
}
const REVIEW_ROWS = [
  tx("a", "2026-12-03"),
  tx("b", "2026-12-02"),
  { ...tx("c", "2026-12-02"), category: "Rent" },
  tx("d", "2026-12-01"),
];
const ids = () => list.pageRows.map((row) => row.id);
const sorted = (id: string, category: string) => {
  const row = REVIEW_ROWS.find((entry) => entry.id === id);
  if (!row) throw new Error(id);
  return act(async () => list.mergeRow({ ...row, category }));
};

describe.each([12, "all" as const])(
  "the list without a category (%s)",
  (month) => {
    let root: Root;
    beforeEach(async () => {
      params.current = new URLSearchParams();
      fetchPage.mockReset();
      fetchPage.mockResolvedValue({
        rows: [],
        hasMore: false,
        nextCursor: null,
      });
      root = createRoot(document.createElement("div"));
      await act(async () => root.render(createElement(ReviewProbe, { month })));
    });
    afterEach(() => act(() => root.unmount()));

    it("keeps a sorted booking in its place and counts it as done", async () => {
      expect(ids()).toEqual(["a", "b", "d"]);
      expect(list.liveSummary).toContain("summary 3");
      await sorted("b", "Groceries");
      expect(ids()).toEqual(["a", "b", "d"]);
      expect(list.pageRows[1]?.category).toBe("Groceries");
      expect(list.review.kept.has("b")).toBe(true);
      expect(list.review.count).toBe(2);
      expect(list.liveSummary).toContain("summary 2");
    });

    it("does not move it either while the list is sorted by category", async () => {
      act(() => list.toggleSort("category"));
      const before = ids();
      await sorted("b", "Groceries");
      expect(ids()).toEqual(before);
    });

    it("leaves it out once the list opens again, and shows it under All", async () => {
      await sorted("b", "Groceries");
      act(() => list.review.setChoice("all"));
      expect(ids()).toEqual(["a", "c", "b", "d"]);
      act(() => list.review.setChoice("review"));
      expect(ids()).toEqual(["a", "d"]);
    });

    it("opens it again after an undo", async () => {
      await sorted("b", "Groceries");
      await sorted("b", "Other");
      expect(list.review.kept.size).toBe(0);
      expect(list.review.count).toBe(3);
    });

    it("does not hold on to a booking that moved to another year", async () => {
      const [first] = REVIEW_ROWS;
      if (!first) throw new Error("no row");
      await act(async () =>
        list.mergeRow({ ...first, category: "Rent", date: "2025-12-03" }),
      );
      expect(ids()).toEqual(["b", "d"]);
    });

    it("says that everything is done while the ticked ones still show", async () => {
      for (const id of ["a", "b", "d"]) await sorted(id, "Groceries");
      expect(ids()).toEqual(["a", "b", "d"]);
      expect(list.review.done).toBe(false);
      expect(list.liveSummary).toBe("doneBody");
      act(() => list.review.setChoice("review"));
      expect(list.review.done).toBe(true);
    });
  },
);
