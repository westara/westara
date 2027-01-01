import { describe, expect, it } from "vitest";

import {
  resolveBudgetSpendView,
  withBudgetSpendView,
} from "@/lib/captain/budget/budget-spend-view-shared";

const resolve = (query: string) =>
  resolveBudgetSpendView(new URLSearchParams(query));

describe("resolveBudgetSpendView", () => {
  it("opens the categories on a plain visit", () => {
    expect(resolve("")).toBe("categories");
    expect(resolve("year=2026&month=12&flow=expense")).toBe("categories");
    expect(resolve("view=nonsense")).toBe("categories");
  });

  it("opens the bookings for every link that points at one", () => {
    expect(resolve("view=bookings")).toBe("bookings");
    expect(resolve("category=Groceries")).toBe("bookings");
    expect(resolve("search=Rewe")).toBe("bookings");
    expect(resolve("tx=abc")).toBe("bookings");
    expect(resolve("accountId=abc")).toBe("bookings");
  });

  it("shows a picked category's bookings even with an older view in the address", () => {
    expect(resolve("view=categories&category=Rent")).toBe("bookings");
    expect(resolve("view=categories&search=Rewe")).toBe("categories");
  });
});

describe("withBudgetSpendView", () => {
  it("adds the view only where the page would open the other one", () => {
    const month = "/budget/spend?year=2026&month=12";
    expect(withBudgetSpendView(month, "categories")).toBe(month);
    expect(withBudgetSpendView(month, "bookings")).toBe(
      `${month}&view=bookings`,
    );
    expect(withBudgetSpendView(`${month}&view=bookings`, "categories")).toBe(
      month,
    );
    expect(withBudgetSpendView(`${month}&category=Rent`, "bookings")).toBe(
      `${month}&category=Rent`,
    );
    expect(withBudgetSpendView(`${month}&search=Rewe`, "categories")).toBe(
      `${month}&search=Rewe&view=categories`,
    );
  });
});
