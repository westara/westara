import { ChartColumnIncreasing, Percent, Scale } from "lucide-react";
import { describe, expect, it } from "vitest";

import {
  REPORTS_NAV_ITEMS,
  REPORTS_NAV_TABS,
  reportsNavIcon,
  reportsNavTabIsActive,
  reportsTabShownInFocus,
} from "./reports-nav-shared";

describe("reportsNavTabIsActive", () => {
  it("matches exact report routes", () => {
    expect(reportsNavTabIsActive("/reports/aum", "/reports/aum")).toBe(true);
    expect(reportsNavTabIsActive("/reports/realized", "/reports/aum")).toBe(
      false,
    );
  });

  it("matches nested report routes under the same section", () => {
    expect(reportsNavTabIsActive("/reports/aum/import", "/reports/aum")).toBe(
      true,
    );
    expect(
      reportsNavTabIsActive("/reports/realized/export", "/reports/realized"),
    ).toBe(true);
  });

  it("does not match sibling report prefixes", () => {
    expect(reportsNavTabIsActive("/reports/closed", "/reports/aum")).toBe(
      false,
    );
    expect(
      reportsNavTabIsActive("/reports/dividends", "/reports/realized"),
    ).toBe(false);
  });

  it("marks the overview only on /reports itself", () => {
    expect(reportsNavTabIsActive("/reports", "/reports")).toBe(true);
    expect(reportsNavTabIsActive("/reports/aum", "/reports")).toBe(false);
  });

  it("keeps the investment tabs out of household focus", () => {
    const shown = (focus: "household" | "portfolio" | "unified") =>
      REPORTS_NAV_TABS.filter((tab) => reportsTabShownInFocus(tab.id, focus));
    expect(shown("household").map((tab) => tab.id)).toEqual(["all", "aum"]);
    expect(shown("portfolio")).toHaveLength(6);
    expect(shown("unified")).toHaveLength(6);
  });

  it("exposes six tabs, the overview first", () => {
    expect(REPORTS_NAV_TABS).toHaveLength(6);
    expect(REPORTS_NAV_TABS.map((tab) => tab.id)).toEqual([
      "all",
      "realized",
      "closed",
      "dividends",
      "aum",
      "benchmarks",
    ]);
    expect(REPORTS_NAV_TABS.map((tab) => tab.href)).toEqual([
      "/reports",
      "/reports/realized",
      "/reports/closed",
      "/reports/dividends",
      "/reports/aum",
      "/reports/benchmarks",
    ]);
  });
});

describe("reports nav icon parity", () => {
  it("keeps one icon per report page tab", () => {
    for (const item of REPORTS_NAV_ITEMS) {
      expect(reportsNavIcon(item.id)).toBe(item.icon);
      const tab = REPORTS_NAV_TABS.find((entry) => entry.id === item.id);
      expect(tab?.icon).toBe(item.icon);
    }
    expect(reportsNavIcon("dividends")).toBe(Percent);
    expect(reportsNavIcon("aum")).toBe(ChartColumnIncreasing);
    expect(reportsNavIcon("benchmarks")).toBe(Scale);
  });
});
