import { describe, expect, it } from "vitest";

import {
  CALCULATORS_NAV_ITEMS,
  CALCULATORS_NAV_TAB_IDS,
  calculatorsNavTabIsActive,
} from "@/lib/captain/calculators/calculators-nav-shared";
import { REPORTS_NAV_ITEMS } from "@/lib/captain/reports/reports-nav-shared";

describe("calculators nav", () => {
  it("lists FIRE first, then loan and investment, under /calculators", () => {
    expect(CALCULATORS_NAV_TAB_IDS).toEqual(["fire", "loan", "investment"]);
    for (const item of CALCULATORS_NAV_ITEMS) {
      expect(item.href.startsWith("/calculators/")).toBe(true);
    }
  });

  it("keeps the calculators out of Berichte", () => {
    const reports = REPORTS_NAV_ITEMS.map((item) => item.href);
    for (const id of CALCULATORS_NAV_TAB_IDS) {
      expect(reports).not.toContain(`/reports/${id}`);
    }
  });

  it("marks the tab active on its page and below it only", () => {
    expect(
      calculatorsNavTabIsActive("/calculators/fire", "/calculators/fire"),
    ).toBe(true);
    expect(
      calculatorsNavTabIsActive("/calculators/fire/x", "/calculators/fire"),
    ).toBe(true);
    expect(
      calculatorsNavTabIsActive("/calculators/fireplace", "/calculators/fire"),
    ).toBe(false);
    expect(calculatorsNavTabIsActive("/calculators", "/calculators/fire")).toBe(
      false,
    );
  });
});
