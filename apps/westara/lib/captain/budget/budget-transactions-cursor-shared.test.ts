import { describe, expect, it } from "vitest";
import {
  appendBudgetTransactionPages,
  type BudgetTransactionRow,
  budgetTransactionCursorFromLastRow,
  decodeBudgetTransactionCursor,
  encodeBudgetTransactionCursor,
  isBudgetTransactionStrictlyOlderThanCursor,
  paginateBudgetTransactionsDesc,
} from "@/lib/captain/budget/budget-transactions-shared";

const sample = {
  id: "tx-1",
  date: "2026-03-15",
  createdAt: "2026-03-15T12:00:00.000Z",
} as const;

function row(
  id: string,
  date: string,
  createdAt: string,
): Pick<BudgetTransactionRow, "date" | "createdAt" | "id"> {
  return { id, date, createdAt };
}

describe("budget transaction year-All cursor", () => {
  it("round-trips encode/decode", () => {
    const encoded = encodeBudgetTransactionCursor(sample);
    expect(decodeBudgetTransactionCursor(encoded)).toEqual({
      date: sample.date,
      createdAt: sample.createdAt,
      id: sample.id,
    });
  });

  it("rejects malformed cursors", () => {
    expect(decodeBudgetTransactionCursor(null)).toBeNull();
    expect(decodeBudgetTransactionCursor("nope")).toBeNull();
    expect(decodeBudgetTransactionCursor("not-a-date\tx\ty")).toBeNull();
  });

  it("builds cursor from last row", () => {
    const rows = [
      { id: "a", date: "2026-01-01", createdAt: "2026-01-01T00:00:00.000Z" },
      sample,
    ] as BudgetTransactionRow[];
    expect(budgetTransactionCursorFromLastRow(rows)).toBe(
      encodeBudgetTransactionCursor(sample),
    );
    expect(budgetTransactionCursorFromLastRow([])).toBeNull();
  });

  it("appendBudgetTransactionPages dedupes by id", () => {
    const a = { id: "a" } as BudgetTransactionRow;
    const b = { id: "b" } as BudgetTransactionRow;
    const c = { id: "c" } as BudgetTransactionRow;
    expect(
      appendBudgetTransactionPages([a, b], [b, c]).map((r) => r.id),
    ).toEqual(["a", "b", "c"]);
    expect(appendBudgetTransactionPages([a], [])).toEqual([a]);
  });

  it("orders strictly older than cursor for DESC paging", () => {
    const cursor = {
      date: "2026-06-15",
      createdAt: "2026-06-15T10:00:00.000Z",
      id: "m",
    };
    expect(
      isBudgetTransactionStrictlyOlderThanCursor(
        row("a", "2026-06-14", "2026-06-14T00:00:00.000Z"),
        cursor,
      ),
    ).toBe(true);
    expect(
      isBudgetTransactionStrictlyOlderThanCursor(
        row("z", "2026-06-15", "2026-06-15T09:00:00.000Z"),
        cursor,
      ),
    ).toBe(true);
    expect(
      isBudgetTransactionStrictlyOlderThanCursor(
        row("a", "2026-06-15", "2026-06-15T10:00:00.000Z"),
        cursor,
      ),
    ).toBe(true);
    expect(
      isBudgetTransactionStrictlyOlderThanCursor(
        row("m", "2026-06-15", "2026-06-15T10:00:00.000Z"),
        cursor,
      ),
    ).toBe(false);
    expect(
      isBudgetTransactionStrictlyOlderThanCursor(
        row("z", "2026-06-16", "2026-06-16T00:00:00.000Z"),
        cursor,
      ),
    ).toBe(false);
  });

  it("paginateBudgetTransactionsDesc pages without overlap", () => {
    const sortedDesc = [
      row("c", "2026-03-03", "2026-03-03T00:00:00.000Z"),
      row("b", "2026-02-02", "2026-02-02T00:00:00.000Z"),
      row("a", "2026-01-01", "2026-01-01T00:00:00.000Z"),
    ];
    const first = paginateBudgetTransactionsDesc(sortedDesc, 2);
    expect(first.rows.map((r) => r.id)).toEqual(["c", "b"]);
    expect(first.hasMore).toBe(true);
    expect(first.nextCursor).toBeTruthy();

    const second = paginateBudgetTransactionsDesc(
      sortedDesc,
      2,
      decodeBudgetTransactionCursor(first.nextCursor),
    );
    expect(second.rows.map((r) => r.id)).toEqual(["a"]);
    expect(second.hasMore).toBe(false);
    expect(second.nextCursor).toBeNull();

    const firstIds = new Set(first.rows.map((r) => r.id));
    for (const r of second.rows) {
      expect(firstIds.has(r.id)).toBe(false);
    }
  });
});
