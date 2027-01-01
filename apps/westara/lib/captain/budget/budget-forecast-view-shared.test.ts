import { describe, expect, it } from "vitest";
import {
  buildFocusMonths,
  buildForecastVisibleMonths,
  defaultMonthForForecastCreate,
  focusPeriodLabel,
  forecastVisiblePeriodScope,
  isSteadyAcrossMonths,
  parseBudgetForecastView,
  resolveBudgetForecastView,
  resolveForecastAnchorMonth,
  toggleBudgetForecastView,
} from "@/lib/captain/budget/budget-forecast-view-shared";

describe("parseBudgetForecastView", () => {
  it("defaults to focus", () => {
    expect(parseBudgetForecastView(null)).toBe("focus");
    expect(parseBudgetForecastView("focus")).toBe("focus");
  });

  it("parses year only when explicit", () => {
    expect(parseBudgetForecastView("year")).toBe("year");
  });
});

describe("resolveBudgetForecastView", () => {
  it("defaults to focus on desktop and mobile", () => {
    expect(resolveBudgetForecastView(null, false)).toBe("focus");
    expect(resolveBudgetForecastView(null, true)).toBe("focus");
  });

  it("honors explicit URL values", () => {
    expect(resolveBudgetForecastView("focus", false)).toBe("focus");
    expect(resolveBudgetForecastView("year", true)).toBe("year");
    expect(resolveBudgetForecastView("year", false)).toBe("year");
  });
});

describe("buildFocusMonths", () => {
  it("returns anchor plus next two months", () => {
    expect(buildFocusMonths(7)).toEqual([7, 8, 9]);
  });

  it("backs up to Oct–Dec in November and December so three months always show", () => {
    expect(buildFocusMonths(11)).toEqual([10, 11, 12]);
    expect(buildFocusMonths(12)).toEqual([10, 11, 12]);
  });
});

describe("resolveForecastAnchorMonth", () => {
  it("uses calendar month for the current year", () => {
    expect(
      resolveForecastAnchorMonth({
        year: 2026,
        currentYear: 2026,
        currentMonth: 7,
      }),
    ).toBe(7);
  });

  it("uses January for other years", () => {
    expect(
      resolveForecastAnchorMonth({
        year: 2025,
        currentYear: 2026,
        currentMonth: 7,
      }),
    ).toBe(1);
  });
});

describe("defaultMonthForForecastCreate", () => {
  it("keeps a clicked cell month", () => {
    expect(
      defaultMonthForForecastCreate({
        cellMonth: 5,
        year: 2026,
        currentYear: 2026,
        currentMonth: 8,
      }),
    ).toBe(5);
  });

  it("uses the calendar month when no cell is chosen in the current year", () => {
    expect(
      defaultMonthForForecastCreate({
        year: 2026,
        currentYear: 2026,
        currentMonth: 8,
      }),
    ).toBe(8);
  });

  it("uses January when no cell is chosen in another year", () => {
    expect(
      defaultMonthForForecastCreate({
        year: 2025,
        currentYear: 2026,
        currentMonth: 8,
      }),
    ).toBe(1);
  });
});

describe("buildForecastVisibleMonths", () => {
  it("returns twelve months in year view", () => {
    expect(buildForecastVisibleMonths("year", 7)).toHaveLength(12);
  });

  it("returns focus window in focus view", () => {
    expect(buildForecastVisibleMonths("focus", 7)).toEqual([7, 8, 9]);
  });
});

describe("focusPeriodLabel", () => {
  it("formats a multi-month window", () => {
    expect(focusPeriodLabel(2026, [7, 8, 9])).toBe("Jul–Sep 2026");
  });
});

describe("toggleBudgetForecastView", () => {
  it("toggles between year and focus", () => {
    expect(toggleBudgetForecastView("year")).toBe("focus");
    expect(toggleBudgetForecastView("focus")).toBe("year");
  });
});

describe("isSteadyAcrossMonths", () => {
  it("is steady when every visible month matches and is above zero", () => {
    expect(
      isSteadyAcrossMonths(
        { byMonth: { 10: 1150, 11: 1150, 12: 1150 } },
        [10, 11, 12],
      ),
    ).toBe(true);
  });

  it("stays open when the months vary", () => {
    expect(
      isSteadyAcrossMonths(
        { byMonth: { 10: 40, 11: 60, 12: 420 } },
        [10, 11, 12],
      ),
    ).toBe(false);
  });

  it("stays open when every visible month is zero", () => {
    expect(
      isSteadyAcrossMonths({ byMonth: { 10: 0, 11: 0, 12: 0 } }, [10, 11, 12]),
    ).toBe(false);
  });

  it("stays open when a visible month is missing", () => {
    expect(
      isSteadyAcrossMonths({ byMonth: { 10: 100, 12: 100 } }, [10, 11, 12]),
    ).toBe(false);
  });

  it("is not steady for an empty month window", () => {
    expect(isSteadyAcrossMonths({ byMonth: { 10: 100 } }, [])).toBe(false);
  });
});

describe("forecastVisiblePeriodScope", () => {
  const monthNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Okt",
    "Nov",
    "Dez",
  ];
  const monthLabel = (month: number) => monthNames[month - 1] ?? String(month);

  it("uses the year in year view", () => {
    expect(
      forecastVisiblePeriodScope({
        view: "year",
        year: 2026,
        months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        monthLabel,
      }),
    ).toBe("2026");
  });

  it("drops the year from a focus window", () => {
    expect(
      forecastVisiblePeriodScope({
        view: "focus",
        year: 2026,
        months: [10, 11, 12],
        monthLabel,
      }),
    ).toBe("Okt–Dez");
  });

  it("uses the month name for a one-month window", () => {
    expect(
      forecastVisiblePeriodScope({
        view: "focus",
        year: 2026,
        months: [12],
        monthLabel,
      }),
    ).toBe("Dez");
  });

  it("falls back to the year when no months are visible", () => {
    expect(
      forecastVisiblePeriodScope({
        view: "focus",
        year: 2026,
        months: [],
        monthLabel,
      }),
    ).toBe("2026");
  });
});
