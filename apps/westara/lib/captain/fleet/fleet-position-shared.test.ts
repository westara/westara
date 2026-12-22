import { describe, expect, it } from "vitest";

import { pickLastLoggedDividend } from "@/lib/captain/fleet/fleet-position-shared";

describe("pickLastLoggedDividend", () => {
  it("returns the latest dividend by date", () => {
    expect(
      pickLastLoggedDividend([
        {
          id: "a",
          transactionDate: "2024-03-14",
          transactionType: "dividend",
          amountEur: "1.54",
        },
        {
          id: "b",
          transactionDate: "2025-03-14",
          transactionType: "dividend",
          amountEur: 2.1,
        },
        {
          id: "c",
          transactionDate: "2025-06-01",
          transactionType: "buy",
          amountEur: 1000,
        },
      ]),
    ).toEqual({
      id: "b",
      transactionDate: "2025-03-14",
      amountEur: 2.1,
    });
  });

  it("uses absolute amount and id as date tie-break", () => {
    expect(
      pickLastLoggedDividend([
        {
          id: "z",
          transactionDate: "2025-01-01",
          transactionType: "dividend",
          amountEur: -3.5,
        },
        {
          id: "a",
          transactionDate: "2025-01-01",
          transactionType: "dividend",
          amountEur: 1,
        },
      ]),
    ).toEqual({
      id: "z",
      transactionDate: "2025-01-01",
      amountEur: 3.5,
    });
  });

  it("returns null when no dividends", () => {
    expect(
      pickLastLoggedDividend([
        {
          id: "x",
          transactionDate: "2025-01-01",
          transactionType: "buy",
          amountEur: 10,
        },
      ]),
    ).toBeNull();
  });
});
