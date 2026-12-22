import { describe, expect, it } from "vitest";

import {
  BUDGET_TRANSACTION_SEARCH_SCAN_CAP,
  budgetTransactionSearchCursorQueryMatches,
  decodeBudgetTransactionSearchCursor,
  encodeBudgetTransactionSearchCursor,
  hashBudgetInboxSearchQuery,
  scanBudgetTransactionsForSearch,
} from "@/lib/captain/budget/budget-transactions-search-cursor-shared";
import { decodeBudgetTransactionCursor } from "@/lib/captain/budget/budget-transactions-shared";

type Row = { id: string; date: string; createdAt: string; payee: string };

function row(id: string, date: string, payee: string): Row {
  return {
    id,
    date,
    createdAt: `${date}T12:00:00.000Z`,
    payee,
  };
}

/** Newest first: filler, Typora, filler, Typora. */
const dec = row("dec", "2026-12-01", "Filler");
const april = row("april", "2026-04-17", "Typora");
const feb = row("feb", "2026-02-02", "Filler");
const jan = row("jan", "2026-01-20", "Typora");
const year = [dec, april, feb, jan];

const isTypora = (entry: Row) => entry.payee === "Typora";

describe("budget transaction search cursor", () => {
  it("encodes the last scanned row with a stable query hash", () => {
    const encoded = encodeBudgetTransactionSearchCursor(april, "typora");
    const decoded = decodeBudgetTransactionSearchCursor(encoded);
    expect(decoded).toEqual({
      date: "2026-04-17",
      createdAt: "2026-04-17T12:00:00.000Z",
      id: "april",
      qHash: hashBudgetInboxSearchQuery("typora"),
    });
    expect(hashBudgetInboxSearchQuery("typora")).toMatch(/^[0-9a-f]{8}$/);
    expect(hashBudgetInboxSearchQuery("typora")).not.toBe(
      hashBudgetInboxSearchQuery("typorb"),
    );
    expect(decodeBudgetTransactionCursor(encoded)).toBeNull();
    expect(decodeBudgetTransactionSearchCursor("2026-04-17\tstamp\tid")).toBe(
      null,
    );
  });

  it("rejects a cursor bound to a different query", () => {
    const cursor = encodeBudgetTransactionSearchCursor(dec, "typora");
    expect(budgetTransactionSearchCursorQueryMatches(null, "typora")).toBe(
      "absent",
    );
    expect(budgetTransactionSearchCursorQueryMatches(cursor, "typora")).toBe(
      "match",
    );
    expect(budgetTransactionSearchCursorQueryMatches(cursor, "rewe")).toBe(
      "mismatch",
    );
    expect(
      budgetTransactionSearchCursorQueryMatches("not-a-cursor", "typora"),
    ).toBe("mismatch");
    expect(
      scanBudgetTransactionsForSearch(year, {
        query: "rewe",
        limit: 1,
        cursor,
        matches: isTypora,
      }),
    ).toEqual({ error: "cursor_mismatch" });
  });

  it("pages from the last scanned row and reports unscanned rows", () => {
    const first = scanBudgetTransactionsForSearch(year, {
      query: "  Typora ",
      limit: 1,
      matches: isTypora,
    });
    expect(first).toMatchObject({
      scanned: 2,
      hasMore: true,
    });
    if ("error" in first) throw new Error("cursor mismatch");
    expect(first.rows.map((entry) => entry.id)).toEqual(["april"]);
    expect(decodeBudgetTransactionSearchCursor(first.nextCursor)?.id).toBe(
      "april",
    );

    const second = scanBudgetTransactionsForSearch(year, {
      query: "typora",
      limit: 1,
      cursor: first.nextCursor,
      matches: isTypora,
    });
    if ("error" in second) throw new Error("cursor mismatch");
    expect(second.rows.map((entry) => entry.id)).toEqual(["jan"]);
    expect(second.hasMore).toBe(false);
    expect(second.nextCursor).toBeNull();

    const exhausted = scanBudgetTransactionsForSearch(year, {
      query: "typora",
      limit: 50,
      matches: isTypora,
    });
    if ("error" in exhausted) throw new Error("cursor mismatch");
    expect(exhausted.rows.map((entry) => entry.id)).toEqual(["april", "jan"]);
    expect(exhausted.hasMore).toBe(false);
    expect(exhausted.scanned).toBe(year.length);
  });

  it("returns a cursor when the scan cap stops before the period ends", () => {
    const capped = scanBudgetTransactionsForSearch(year, {
      query: "typora",
      limit: 10,
      scanCap: 1,
      matches: isTypora,
    });
    if ("error" in capped) throw new Error("cursor mismatch");
    expect(capped.rows).toEqual([]);
    expect(capped.scanned).toBe(1);
    expect(capped.hasMore).toBe(true);
    expect(decodeBudgetTransactionSearchCursor(capped.nextCursor)?.id).toBe(
      "dec",
    );
    expect(BUDGET_TRANSACTION_SEARCH_SCAN_CAP).toBe(20_000);
  });
});
