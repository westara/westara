import { describe, expect, it } from "vitest";

import {
  buildCalendarMonthGrid,
  calendarMonthFromIso,
  calendarWeekdayLabels,
  calendarWeekStartsOn,
  isoDateFromParts,
  isoDateToday,
  parseIsoCalendarDate,
  shiftCalendarMonth,
} from "@/lib/captain/core/date-picker-calendar-shared";

describe("isoDateFromParts", () => {
  it("pads month and day", () => {
    expect(isoDateFromParts(2026, 8, 26)).toBe("2026-08-26");
    expect(isoDateFromParts(2026, 1, 1)).toBe("2026-01-01");
  });
});

describe("isoDateToday", () => {
  it("uses the local calendar day", () => {
    expect(isoDateToday(new Date(2026, 7, 26, 23, 15))).toBe("2026-08-26");
  });
});

describe("parseIsoCalendarDate", () => {
  it("reads year and month from ISO dates", () => {
    expect(parseIsoCalendarDate("2026-08-26")).toEqual({
      year: 2026,
      month: 8,
    });
  });

  it("rejects non-ISO values", () => {
    expect(parseIsoCalendarDate("26.08.2026")).toBeNull();
    expect(parseIsoCalendarDate("")).toBeNull();
  });
});

describe("calendarMonthFromIso", () => {
  it("falls back to today when the value is empty", () => {
    expect(calendarMonthFromIso("", new Date(2026, 7, 26))).toEqual({
      year: 2026,
      month: 8,
    });
  });
});

describe("shiftCalendarMonth", () => {
  it("wraps across years", () => {
    expect(shiftCalendarMonth({ year: 2026, month: 1 }, -1)).toEqual({
      year: 2025,
      month: 12,
    });
    expect(shiftCalendarMonth({ year: 2025, month: 12 }, 1)).toEqual({
      year: 2026,
      month: 1,
    });
  });
});

describe("calendarWeekStartsOn", () => {
  it("starts Monday for European product locales", () => {
    expect(calendarWeekStartsOn("de-DE")).toBe(1);
    expect(calendarWeekStartsOn("en-DE")).toBe(1);
  });

  it("starts Sunday for US order", () => {
    expect(calendarWeekStartsOn("en-US")).toBe(0);
  });
});

describe("buildCalendarMonthGrid", () => {
  it("leads August 2026 with 27 Jul when the week starts Monday", () => {
    const grid = buildCalendarMonthGrid({ year: 2026, month: 8 }, 1);
    expect(grid).toHaveLength(42);
    expect(grid[0]).toEqual({ iso: "2026-07-27", day: 27, inMonth: false });
    expect(grid[5]).toEqual({ iso: "2026-08-01", day: 1, inMonth: true });
    expect(grid.find((cell) => cell.iso === "2026-08-26")).toEqual({
      iso: "2026-08-26",
      day: 26,
      inMonth: true,
    });
  });
});

describe("calendarWeekdayLabels", () => {
  it("returns two-letter Monday-first labels for German", () => {
    const labels = calendarWeekdayLabels("de-DE", 1);
    expect(labels).toHaveLength(7);
    expect(labels[0]?.toLowerCase().startsWith("mo")).toBe(true);
    expect(labels[6]?.toLowerCase().startsWith("so")).toBe(true);
  });
});
