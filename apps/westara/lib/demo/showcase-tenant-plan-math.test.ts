import { describe, expect, it } from "vitest";

import {
  businessDay,
  firstBankingDay,
  isBankHoliday,
} from "./showcase-tenant-plan-math";

function monthOf(year: number, month: number) {
  const key = `${year}-${String(month).padStart(2, "0")}`;
  const end = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { year, month, key, end: `${key}-${String(end).padStart(2, "0")}` };
}

describe("bank holidays and banking days", () => {
  it("treats 1 January of any year as a bank holiday", () => {
    expect(isBankHoliday("2026-01-01")).toBe(true);
    expect(isBankHoliday("2027-01-01")).toBe(true);
    expect(isBankHoliday("2027-02-01")).toBe(false);
  });

  it("starts the 2026 book on 2 Jan and, via businessDay, 2 Feb (Sunday 1 Feb)", () => {
    expect(firstBankingDay(monthOf(2026, 1))).toBe(2);
    expect(firstBankingDay(monthOf(2026, 2))).toBe(2);
    expect(businessDay(monthOf(2026, 1), 1, "next")).toBe(2);
    expect(businessDay(monthOf(2026, 2), 1, "next")).toBe(2);
  });

  it("starts 2027 on Mon 4 Jan and Mon 1 Feb", () => {
    expect(firstBankingDay(monthOf(2027, 1))).toBe(4);
    expect(businessDay(monthOf(2027, 1), 1, "next")).toBe(4);
    expect(businessDay(monthOf(2027, 2), 1, "next")).toBe(1);
  });
});
