import { describe, expect, it } from "vitest";

import { isActualsPeriodEmpty } from "@/lib/captain/budget/budget-actuals-empty-shared";

describe("isActualsPeriodEmpty", () => {
  it("is empty when the period has no bookings", () => {
    expect(
      isActualsPeriodEmpty({
        transactionCount: 0,
        categoryFilter: null,
        hasMore: false,
      }),
    ).toBe(true);
  });

  it("keeps the workbench once a booking exists", () => {
    expect(
      isActualsPeriodEmpty({
        transactionCount: 1,
        categoryFilter: null,
        hasMore: false,
      }),
    ).toBe(false);
  });

  it("keeps the workbench when a category filter explains the empty inbox", () => {
    expect(
      isActualsPeriodEmpty({
        transactionCount: 0,
        categoryFilter: "Groceries",
        hasMore: false,
      }),
    ).toBe(false);
  });

  it("keeps the workbench when an account filter explains the empty inbox", () => {
    expect(
      isActualsPeriodEmpty({
        transactionCount: 0,
        categoryFilter: null,
        accountFilter: "550e8400-e29b-41d4-a716-446655440000",
        hasMore: false,
      }),
    ).toBe(false);
  });

  it("keeps the inbox when Year-All still has more pages", () => {
    expect(
      isActualsPeriodEmpty({
        transactionCount: 0,
        categoryFilter: null,
        hasMore: true,
      }),
    ).toBe(false);
  });

  it("keeps the workbench when a search explains the empty inbox", () => {
    expect(
      isActualsPeriodEmpty({
        transactionCount: 0,
        search: "zzqx",
        hasMore: false,
      }),
    ).toBe(false);
  });

  it("keeps the workbench when a flow or off-plan filter explains the empty inbox", () => {
    expect(
      isActualsPeriodEmpty({
        transactionCount: 0,
        flowFilter: "expense",
        hasMore: false,
      }),
    ).toBe(false);
    expect(
      isActualsPeriodEmpty({
        transactionCount: 0,
        offPlanOnly: true,
        hasMore: false,
      }),
    ).toBe(false);
  });
});
