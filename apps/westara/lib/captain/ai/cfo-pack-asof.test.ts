import { describe, expect, it } from "vitest";

import {
  buildCfoPack,
  cfoPackReferenceAsOf,
} from "@/lib/captain/ai/cfo-pack-shared";

/** Bookings only through 2026-10-08; anchoring on month-end skews runway/savings. */
describe("cfoPackReferenceAsOf mid-month CFO pack", () => {
  const actuals = [
    {
      id: "groc",
      date: "2026-10-08",
      payee: "REWE",
      flow: "expense" as const,
      amount: 15,
      category: "Groceries",
    },
    {
      id: "rent",
      date: "2026-10-01",
      payee: "Landlord",
      flow: "expense" as const,
      amount: 998.25,
      category: "Rent",
    },
    {
      id: "salary",
      date: "2026-10-08",
      payee: "Employer",
      flow: "income" as const,
      amount: 3200,
      category: "Salary",
    },
    {
      id: "future-groc",
      date: "2026-10-20",
      payee: "REWE",
      flow: "expense" as const,
      amount: 500,
      category: "Groceries",
    },
  ];

  it("clamps as-of to today inside the current month", () => {
    const today = new Date("2026-10-08T12:00:00Z");
    expect(cfoPackReferenceAsOf(2026, 10, today)).toBe("2026-10-08");
  });

  it("differs from month-end as-of for the same bookings", () => {
    const mid = buildCfoPack({
      asOf: "2026-10-08",
      cashOnHand: 10_000,
      actuals,
    });
    const monthEnd = buildCfoPack({
      asOf: "2026-10-31",
      cashOnHand: 10_000,
      actuals,
    });
    expect(mid.runwayMonths).not.toBe(monthEnd.runwayMonths);
    expect(mid.burn).not.toBe(monthEnd.burn);
  });
});
