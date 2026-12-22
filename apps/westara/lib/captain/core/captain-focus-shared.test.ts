import { describe, expect, it } from "vitest";

import {
  filterCaptainMobileMoreGroups,
  filterCaptainMobileNav,
  filterCaptainNavGroups,
  normalizeCaptainFocus,
  resolveCaptainBarKpiMode,
  shouldHideHouseholdNav,
  shouldHideInvestmentNav,
  shouldShowBridgeHouseholdChrome,
  shouldShowBridgeInvestmentChrome,
} from "@/lib/captain/core/captain-focus-shared";
import {
  buildCaptainMobileMoreGroupsTranslated,
  buildCaptainMobileNav,
  buildCaptainNavGroups,
} from "@/lib/captain/nav/captain-nav";

const t = (ns: string, key: string) => `${ns}.${key}`;

describe("captain-focus-shared", () => {
  it("defaults unknown values to unified", () => {
    expect(normalizeCaptainFocus(null)).toBe("unified");
    expect(normalizeCaptainFocus("invalid")).toBe("unified");
  });

  it("hides investment nav only for household focus", () => {
    expect(shouldHideInvestmentNav("household")).toBe(true);
    expect(shouldHideInvestmentNav("unified")).toBe(false);
    expect(shouldHideInvestmentNav("portfolio")).toBe(false);
  });

  it("hides household nav only for portfolio focus", () => {
    expect(shouldHideHouseholdNav("portfolio")).toBe(true);
    expect(shouldHideHouseholdNav("household")).toBe(false);
    expect(shouldHideHouseholdNav("unified")).toBe(false);
  });

  it("hides Übersicht equity chrome in household focus and household chrome in portfolio focus", () => {
    expect(shouldShowBridgeInvestmentChrome("household")).toBe(false);
    expect(shouldShowBridgeInvestmentChrome("portfolio")).toBe(true);
    expect(shouldShowBridgeInvestmentChrome("unified")).toBe(true);
    expect(shouldShowBridgeHouseholdChrome("portfolio")).toBe(false);
    expect(shouldShowBridgeHouseholdChrome("household")).toBe(true);
    expect(shouldShowBridgeHouseholdChrome("unified")).toBe(true);
  });

  it("keeps bar Vermögen only in household focus on every route", () => {
    expect(resolveCaptainBarKpiMode("/bridge", "household")).toBe("netWorth");
    expect(resolveCaptainBarKpiMode("/bridge?setup=1", "household")).toBe(
      "netWorth",
    );
    expect(resolveCaptainBarKpiMode("/accounts", "household")).toBe("netWorth");
    expect(resolveCaptainBarKpiMode("/budget/spend", "household")).toBe(
      "netWorth",
    );
    expect(resolveCaptainBarKpiMode("/budget", "household")).toBe("netWorth");
    expect(resolveCaptainBarKpiMode("/settings/profile", "household")).toBe(
      "netWorth",
    );
    expect(resolveCaptainBarKpiMode("/bridge", "unified")).toBe("hidden");
    expect(resolveCaptainBarKpiMode("/bridge", "portfolio")).toBe("hidden");
    expect(resolveCaptainBarKpiMode("/fleet", "unified")).toBe("full");
  });

  it("keeps bar Vermögen only on budget pages in every focus", () => {
    for (const focus of ["unified", "portfolio", "household"] as const) {
      expect(resolveCaptainBarKpiMode("/budget", focus)).toBe("netWorth");
      expect(resolveCaptainBarKpiMode("/budget/spend", focus)).toBe("netWorth");
      expect(
        resolveCaptainBarKpiMode("/budget/spend?year=2026&month=12", focus),
      ).toBe("netWorth");
    }
    // Prefix match only on the /budget segment, not look-alike routes.
    expect(resolveCaptainBarKpiMode("/budgets", "unified")).toBe("full");
    expect(resolveCaptainBarKpiMode("/budget-ai", "unified")).toBe("full");
  });

  it("hides the duplicate bar KPI pulse on the Accounts registry but keeps it on Sachwerte", () => {
    expect(resolveCaptainBarKpiMode("/accounts", "unified")).toBe("hidden");
    expect(resolveCaptainBarKpiMode("/accounts", "portfolio")).toBe("hidden");
    expect(resolveCaptainBarKpiMode("/accounts?slice=cash", "unified")).toBe(
      "hidden",
    );
    expect(resolveCaptainBarKpiMode("/accounts?view=illiquid", "unified")).toBe(
      "full",
    );
    expect(
      resolveCaptainBarKpiMode("/accounts?view=illiquid", "portfolio"),
    ).toBe("full");
    expect(
      resolveCaptainBarKpiMode("/accounts?view=illiquid", "household"),
    ).toBe("netWorth");
  });

  it("filters portfolio investment items for household focus but keeps overview + accounts", () => {
    const groups = filterCaptainNavGroups(
      buildCaptainNavGroups(t),
      "household",
    );
    const command = groups.find((group) => group.id === "command");
    // Übersicht's two dashboards stay in household focus (2026-12-20).
    expect(command?.items.map((item) => item.href)).toEqual([
      "/bridge/wealth",
      "/bridge/household",
      "/accounts",
    ]);
    expect(
      groups
        .find((group) => group.id === "household")
        ?.items.map((item) => item.href),
    ).not.toContain("/accounts?view=illiquid");
    expect(
      groups
        .find((group) => group.id === "portfolio")
        ?.items.map((item) => item.href),
    ).toEqual(["/accounts?view=illiquid"]);
    expect(
      groups
        .flatMap((group) => group.items)
        .some((item) => item.href === "/reports"),
    ).toBe(false);
    expect(groups.some((group) => group.id === "household")).toBe(true);
  });

  it("filters out household group for portfolio focus and keeps Berichte", () => {
    const groups = filterCaptainNavGroups(
      buildCaptainNavGroups(t),
      "portfolio",
    );
    expect(groups.map((group) => group.id)).toEqual(["command", "portfolio"]);
    const command = groups.find((group) => group.id === "command");
    // Portfolio focus hides the Haushalt dashboard with the household group.
    expect(command?.items.map((item) => item.href)).toEqual([
      "/bridge/wealth",
      "/accounts",
    ]);
    const portfolio = groups.find((group) => group.id === "portfolio");
    expect(portfolio?.items.map((item) => item.href)).toEqual([
      "/radar",
      "/fleet",
      "/log",
      "/accounts?view=illiquid",
      "/reports",
    ]);
    expect(groups.some((group) => group.id === "household")).toBe(false);
  });

  it("does not filter nav for unified focus", () => {
    const full = buildCaptainNavGroups(t);
    expect(filterCaptainNavGroups(full, "unified")).toEqual(full);
  });

  it("drops the Haushalt dashboard from the phone menu in portfolio focus", () => {
    const groups = filterCaptainMobileMoreGroups(
      buildCaptainMobileMoreGroupsTranslated(t),
      "portfolio",
    );
    const hrefs = groups.flatMap((group) =>
      group.items.map((item) => item.href),
    );
    expect(hrefs).toContain("/bridge/wealth");
    expect(hrefs).not.toContain("/bridge/household");
  });

  it("keeps household destinations in mobile more for household focus", () => {
    const groups = filterCaptainMobileMoreGroups(
      buildCaptainMobileMoreGroupsTranslated(t),
      "household",
    );
    const household = groups.find((group) => group.id === "household");
    expect(household?.items.map((item) => item.href)).toContain("/budget");
    expect(household?.items.map((item) => item.href)).toContain(
      "/budget/spend",
    );
    expect(household?.items.map((item) => item.href)).not.toContain(
      "/accounts?view=illiquid",
    );
    expect(
      groups
        .find((group) => group.id === "portfolio")
        ?.items.map((item) => item.href),
    ).toEqual(["/accounts?view=illiquid"]);
    expect(
      groups
        .find((group) => group.id === "command")
        ?.items.map((item) => item.href),
    ).toEqual(["/bridge/wealth", "/bridge/household", "/accounts"]);
    expect(
      groups
        .flatMap((group) => group.items)
        .some((item) => item.href === "/reports"),
    ).toBe(false);
  });

  it("hides household group in mobile more for portfolio focus", () => {
    const groups = filterCaptainMobileMoreGroups(
      buildCaptainMobileMoreGroupsTranslated(t),
      "portfolio",
    );
    expect(groups.some((group) => group.id === "household")).toBe(false);
    expect(
      groups
        .find((group) => group.id === "portfolio")
        ?.items.map((item) => item.href),
    ).toContain("/reports");
  });

  it("filters mobile primary tabs by focus", () => {
    const items = buildCaptainMobileNav(t);
    expect(
      filterCaptainMobileNav(items, "household").map((item) => item.href),
    ).toEqual(["/bridge", "/accounts", "/budget/spend"]);
    expect(
      filterCaptainMobileNav(items, "portfolio").map((item) => item.href),
    ).toEqual(["/bridge", "/accounts", "/fleet"]);
    expect(filterCaptainMobileNav(items, "unified")).toEqual(items);
  });
});
