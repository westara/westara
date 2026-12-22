import { describe, expect, it } from "vitest";
import {
  buildBudgetInboxPageCount,
  clampBudgetInboxPageSize,
  DEFAULT_BUDGET_INBOX_PAGE_SIZE,
  shouldShowBudgetInboxPagination,
  sliceBudgetInboxPage,
} from "@/lib/captain/budget/budget-inbox-pagination-shared";

describe("budget inbox pagination", () => {
  it("clamps page size", () => {
    expect(clampBudgetInboxPageSize(0)).toBe(DEFAULT_BUDGET_INBOX_PAGE_SIZE);
    expect(clampBudgetInboxPageSize(25)).toBe(25);
    expect(clampBudgetInboxPageSize(500)).toBe(100);
  });

  it("builds page count", () => {
    expect(buildBudgetInboxPageCount(0, 25)).toBe(1);
    expect(buildBudgetInboxPageCount(25, 25)).toBe(1);
    expect(buildBudgetInboxPageCount(26, 25)).toBe(2);
  });

  it("slices a page and reports range", () => {
    const rows = Array.from({ length: 30 }, (_, i) => i + 1);
    const first = sliceBudgetInboxPage(rows, 0, 25);
    expect(first.pageRows).toEqual(rows.slice(0, 25));
    expect(first.rangeStart).toBe(1);
    expect(first.rangeEnd).toBe(25);
    expect(first.pageCount).toBe(2);

    const second = sliceBudgetInboxPage(rows, 1, 25);
    expect(second.pageRows).toEqual(rows.slice(25));
    expect(second.rangeStart).toBe(26);
    expect(second.rangeEnd).toBe(30);
  });

  it("shows pagination above threshold", () => {
    expect(shouldShowBudgetInboxPagination(25)).toBe(false);
    expect(shouldShowBudgetInboxPagination(26)).toBe(true);
  });
});
