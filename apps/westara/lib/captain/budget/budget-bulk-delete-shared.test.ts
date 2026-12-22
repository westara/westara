import { describe, expect, it, vi } from "vitest";

import {
  BUDGET_BULK_DELETE_CHUNK_SIZE,
  budgetBulkCheckState,
  budgetBulkDateRangeIsActive,
  classifyBudgetBulkOutcome,
  filterBudgetRowsByDateRange,
  previewBudgetBulkSelection,
  pruneBudgetBulkSelection,
  runBudgetBulkDelete,
  selectBudgetBulkRange,
  setBudgetBulkIds,
  summarizeBudgetBulkSelection,
  toggleBudgetBulkId,
} from "@/lib/captain/budget/budget-bulk-delete-shared";

// Synthetic data only: fake ids, payees and amounts.
function row(
  n: number,
  over: Partial<{
    date: string;
    amount: number;
    flow: "income" | "expense";
    category: string;
    accountId: string | null;
  }> = {},
) {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    date: "2026-03-10",
    amount: 10,
    flow: "expense" as const,
    category: "Groceries",
    accountId: "acc-a",
    ...over,
  };
}

describe("filterBudgetRowsByDateRange", () => {
  const rows = [
    row(1, { date: "2026-01-31" }),
    row(2, { date: "2026-02-01" }),
    row(3, { date: "2026-02-15" }),
    row(4, { date: "2026-02-28" }),
    row(5, { date: "2026-03-01" }),
  ];

  it("keeps the inclusive range", () => {
    const out = filterBudgetRowsByDateRange(rows, {
      from: "2026-02-01",
      to: "2026-02-28",
    });
    expect(out.map((r) => r.date)).toEqual([
      "2026-02-01",
      "2026-02-15",
      "2026-02-28",
    ]);
  });

  it("treats an empty or invalid bound as open", () => {
    expect(
      filterBudgetRowsByDateRange(rows, { from: "", to: "2026-02-01" }),
    ).toHaveLength(2);
    expect(
      filterBudgetRowsByDateRange(rows, { from: "2026-02-28", to: "nope" }),
    ).toHaveLength(2);
    expect(
      filterBudgetRowsByDateRange(rows, { from: "", to: "" }),
    ).toHaveLength(5);
  });

  it("reads a swapped range the right way round", () => {
    const out = filterBudgetRowsByDateRange(rows, {
      from: "2026-02-28",
      to: "2026-02-01",
    });
    expect(out).toHaveLength(3);
  });

  it("reports whether a range is active", () => {
    expect(budgetBulkDateRangeIsActive({ from: "", to: "" })).toBe(false);
    expect(budgetBulkDateRangeIsActive({ from: "2026-01-01", to: "" })).toBe(
      true,
    );
    expect(budgetBulkDateRangeIsActive({ from: "x", to: "" })).toBe(false);
  });
});

describe("selection helpers", () => {
  const ids = [1, 2, 3].map((n) => row(n).id);

  it("toggles one id without mutating the input", () => {
    const base = new Set<string>();
    const a = toggleBudgetBulkId(base, ids[0]);
    expect([...a]).toEqual([ids[0]]);
    expect(base.size).toBe(0);
    expect(toggleBudgetBulkId(a, ids[0]).size).toBe(0);
  });

  it("ticks and unticks a page", () => {
    const all = setBudgetBulkIds(new Set(), ids, true);
    expect(all.size).toBe(3);
    expect(setBudgetBulkIds(all, [ids[1]], false).size).toBe(2);
  });

  it("derives none / some / all", () => {
    expect(budgetBulkCheckState(new Set(), ids)).toBe("none");
    expect(budgetBulkCheckState(new Set([ids[0]]), ids)).toBe("some");
    expect(budgetBulkCheckState(new Set(ids), ids)).toBe("all");
    expect(budgetBulkCheckState(new Set(ids), [])).toBe("none");
  });

  it("drops ids that are no longer visible", () => {
    const pruned = pruneBudgetBulkSelection(
      new Set(ids),
      new Set([ids[0], ids[2]]),
    );
    expect([...pruned].sort()).toEqual([ids[0], ids[2]].sort());
  });
});

describe("selectBudgetBulkRange", () => {
  const ids = [1, 2, 3, 4, 5].map((n) => row(n).id);

  it("ticks the inclusive range in either direction", () => {
    const fwd = selectBudgetBulkRange(new Set(), ids, ids[1], ids[3], true);
    expect([...fwd].sort()).toEqual(ids.slice(1, 4).sort());
    const back = selectBudgetBulkRange(new Set(), ids, ids[3], ids[1], true);
    expect([...back].sort()).toEqual(ids.slice(1, 4).sort());
  });

  it("unticks a range and keeps rows outside it", () => {
    const out = selectBudgetBulkRange(new Set(ids), ids, ids[1], ids[2], false);
    expect([...out].sort()).toEqual([ids[0], ids[3], ids[4]].sort());
  });

  it("falls back to a single toggle when the anchor is not in the list", () => {
    const out = selectBudgetBulkRange(new Set(), ids, "ghost", ids[2], true);
    expect([...out]).toEqual([ids[2]]);
  });
});

describe("previewBudgetBulkSelection", () => {
  it("returns the first selected rows in list order and the rest as a count", () => {
    const rows = [1, 2, 3, 4, 5, 6, 7].map((n) => row(n));
    const selected = new Set(rows.map((r) => r.id).filter((_, i) => i !== 1));
    const out = previewBudgetBulkSelection(rows, selected, 3);
    expect(out.rows.map((r) => r.id)).toEqual([
      rows[0].id,
      rows[2].id,
      rows[3].id,
    ]);
    expect(out.more).toBe(3);
  });
});

describe("summarizeBudgetBulkSelection", () => {
  it("lists distinct account ids and counts bookings without an account", () => {
    const rows = [
      row(1, { accountId: "acc-b" }),
      row(2, { accountId: "acc-a" }),
      row(3, { accountId: "acc-a" }),
      row(4, { accountId: null }),
    ];
    const summary = summarizeBudgetBulkSelection(
      rows,
      new Set(rows.map((r) => r.id)),
    );
    expect(summary.accountIds).toEqual(["acc-a", "acc-b"]);
    expect(summary.unassignedCount).toBe(1);
    expect(summary.accountCount).toBe(3);
  });

  it("counts exactly the selected rows and sums income minus expense", () => {
    const rows = [
      row(1, { amount: 12.5, flow: "expense", date: "2026-02-03" }),
      row(2, { amount: 7.5, flow: "expense", date: "2026-02-01" }),
      row(3, {
        amount: 100,
        flow: "income",
        date: "2026-02-20",
        accountId: "acc-b",
      }),
      row(4, { amount: 999, flow: "expense" }),
    ];
    const selected = new Set([rows[0].id, rows[1].id, rows[2].id]);
    const summary = summarizeBudgetBulkSelection(rows, selected);
    expect(summary.count).toBe(3);
    expect(summary.total).toBeCloseTo(80, 5);
    expect(summary.firstDate).toBe("2026-02-01");
    expect(summary.lastDate).toBe("2026-02-20");
    expect(summary.accountCount).toBe(2);
  });

  it("counts own-account transfers too (they are deleted as well)", () => {
    const rows = [row(1, { amount: 50, category: "Account transfer" })];
    const summary = summarizeBudgetBulkSelection(rows, new Set([rows[0].id]));
    expect(summary.count).toBe(1);
    expect(summary.total).toBe(-50);
  });

  it("ignores selected ids that are not in the rows", () => {
    const summary = summarizeBudgetBulkSelection([row(1)], new Set(["ghost"]));
    expect(summary).toMatchObject({ count: 0, total: 0, firstDate: null });
  });
});

describe("runBudgetBulkDelete", () => {
  const ids = Array.from({ length: 5 }, (_, i) => row(i + 1).id);

  it("sends every id once, in order, in chunks", async () => {
    const deleteChunk = vi.fn(async (chunk: string[]) => chunk.length);
    const progress = vi.fn();
    const out = await runBudgetBulkDelete([...ids, ids[0]], deleteChunk, {
      chunkSize: 2,
      onProgress: progress,
    });
    expect(deleteChunk.mock.calls.map((c) => c[0])).toEqual([
      [ids[0], ids[1]],
      [ids[2], ids[3]],
      [ids[4]],
    ]);
    expect(out.deletedIds).toEqual(ids);
    expect(out.deletedCount).toBe(5);
    expect(out.error).toBeNull();
    expect(progress.mock.calls.at(-1)).toEqual([5, 5]);
    expect(classifyBudgetBulkOutcome(out)).toBe("success");
  });

  it("uses a safe default chunk size under the API cap", () => {
    expect(BUDGET_BULK_DELETE_CHUNK_SIZE).toBeLessThanOrEqual(1000);
  });

  it("stops at the first failed chunk and keeps the rest", async () => {
    const boom = new Error("server down");
    const deleteChunk = vi
      .fn<(chunk: string[]) => Promise<number>>()
      .mockResolvedValueOnce(2)
      .mockRejectedValueOnce(boom);
    const out = await runBudgetBulkDelete(ids, deleteChunk, { chunkSize: 2 });
    expect(deleteChunk).toHaveBeenCalledTimes(2);
    expect(out.deletedIds).toEqual([ids[0], ids[1]]);
    expect(out.remainingIds).toEqual([ids[2], ids[3], ids[4]]);
    expect(out.error).toBe(boom);
    expect(classifyBudgetBulkOutcome(out)).toBe("partial");
  });

  it("reports a failure on the first chunk as nothing deleted", async () => {
    const deleteChunk = vi.fn().mockRejectedValue(new Error("nope"));
    const out = await runBudgetBulkDelete(ids, deleteChunk, { chunkSize: 2 });
    expect(out.deletedIds).toEqual([]);
    expect(out.remainingIds).toEqual(ids);
    expect(classifyBudgetBulkOutcome(out)).toBe("error-nothing-deleted");
  });

  it("never assumes a chunk was deleted when the server count differs", async () => {
    const deleteChunk = vi
      .fn<(chunk: string[]) => Promise<number>>()
      .mockResolvedValueOnce(1);
    const out = await runBudgetBulkDelete(ids.slice(0, 2), deleteChunk, {
      chunkSize: 2,
    });
    expect(out.deletedIds).toEqual([]);
    expect(out.unverifiedIds).toEqual(ids.slice(0, 2));
    expect(out.deletedCount).toBe(1);
    expect(classifyBudgetBulkOutcome(out)).toBe("unverified");
  });

  it("does nothing for an empty list", async () => {
    const deleteChunk = vi.fn();
    const out = await runBudgetBulkDelete([], deleteChunk);
    expect(deleteChunk).not.toHaveBeenCalled();
    expect(out.deletedCount).toBe(0);
  });
});
