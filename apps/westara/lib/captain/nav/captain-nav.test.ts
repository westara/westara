import {
  ArrowDownUp,
  ChartNoAxesColumn,
  FileSignature,
  Gem,
  Landmark,
  ListChecks,
  ReceiptText,
  Wallet,
} from "lucide-react";
import { describe, expect, it } from "vitest";
import {
  buildCaptainMobileMoreGroupsTranslated,
  buildCaptainMobileNav,
  buildCaptainNavGroups,
  buildCaptainProfileMenuNavItems,
  filterCaptainProfileMenuNavItems,
  isCaptainHouseholdPath,
  isCaptainMobileMoreActive,
  isCaptainMobileStackBackRoute,
  isCaptainMobileTabRoot,
  isCaptainNavActive,
  isCaptainNavActiveInGroup,
  partitionCaptainProfileMenu,
  resolveCaptainNavActiveItem,
} from "@/lib/captain/nav/captain-nav";
import { createCaptainNavTranslator } from "@/lib/captain/nav/captain-nav-messages";
import deMessages from "@/messages/de.json";
import enMessages from "@/messages/en.json";

const t = createCaptainNavTranslator(enMessages.nav);
const captainNavGroups = buildCaptainNavGroups(t);
const captainMobileNav = buildCaptainMobileNav(t);
const captainMobileMoreGroups = buildCaptainMobileMoreGroupsTranslated(t);
const captainProfileMenu = buildCaptainProfileMenuNavItems(t);

function requireReportsItem() {
  const portfolioGroup = captainNavGroups.find((g) => g.id === "portfolio");
  if (!portfolioGroup) throw new Error("Portfolio group missing");
  const reports = portfolioGroup.items.find((item) => item.href === "/reports");
  if (!reports) throw new Error("Reports nav item missing");
  return { portfolioGroup, reports };
}

function requireHouseholdGroup() {
  const householdGroup = captainNavGroups.find((g) => g.id === "household");
  if (!householdGroup) throw new Error("Household group missing");

  const budget = householdGroup.items.find((i) => i.href === "/budget");
  if (!budget) throw new Error("Household nav items missing");

  return { householdGroup, budget };
}

function requirePortfolioGroup() {
  const portfolioGroup = captainNavGroups.find((g) => g.id === "portfolio");
  if (!portfolioGroup) throw new Error("Portfolio group missing");

  const illiquid = portfolioGroup.items.find(
    (item) => item.href === "/accounts?view=illiquid",
  );
  if (!illiquid) throw new Error("Portfolio illiquid nav item missing");

  return { portfolioGroup, illiquid };
}

describe("resolveCaptainNavActiveItem", () => {
  it("selects Berichte for every report route", () => {
    const { portfolioGroup, reports } = requireReportsItem();

    expect(
      resolveCaptainNavActiveItem("/reports/closed", portfolioGroup.items),
    ).toBe(reports);
    expect(
      resolveCaptainNavActiveItem("/reports/dividends", portfolioGroup.items),
    ).toBe(reports);
    expect(
      resolveCaptainNavActiveItem("/reports/aum/import", portfolioGroup.items),
    ).toBe(reports);
    expect(
      resolveCaptainNavActiveItem("/fleet", portfolioGroup.items)?.href,
    ).toBe("/fleet");
  });

  it("selects Illiquid on the accounts illiquid view", () => {
    const { portfolioGroup, illiquid } = requirePortfolioGroup();
    expect(
      resolveCaptainNavActiveItem(
        "/accounts",
        portfolioGroup.items,
        "view=illiquid",
      ),
    ).toBe(illiquid);
    expect(
      resolveCaptainNavActiveItem("/accounts", portfolioGroup.items),
    ).toBeNull();
  });

  it("selects Budget in Household group", () => {
    const { householdGroup, budget } = requireHouseholdGroup();

    expect(resolveCaptainNavActiveItem("/budget", householdGroup.items)).toBe(
      budget,
    );
    expect(
      resolveCaptainNavActiveItem("/reports/closed", householdGroup.items),
    ).toBeNull();
  });

  it("selects Budget AI only on intelligence route", () => {
    const householdGroup = captainNavGroups.find((g) => g.id === "household");
    if (!householdGroup) throw new Error("Household group missing");
    const aiCommand = householdGroup.items.find(
      (i) => i.href === "/budget/intelligence",
    );
    expect(aiCommand).toBeDefined();
    if (!aiCommand) return;
    expect(
      resolveCaptainNavActiveItem("/budget/intelligence", householdGroup.items),
    ).toBe(aiCommand);
    expect(
      resolveCaptainNavActiveItem("/budget", householdGroup.items)?.href,
    ).toBe("/budget");
  });

  it("does not treat a report route as Fleet or Sachwerte", () => {
    const { portfolioGroup, reports } = requireReportsItem();
    const fleet = portfolioGroup.items.find((item) => item.href === "/fleet");
    const illiquid = portfolioGroup.items.find(
      (item) => item.href === "/accounts?view=illiquid",
    );

    expect(
      resolveCaptainNavActiveItem("/reports/dividends", portfolioGroup.items),
    ).toBe(reports);
    expect(
      resolveCaptainNavActiveItem("/reports/dividends", portfolioGroup.items),
    ).not.toBe(fleet);
    expect(
      resolveCaptainNavActiveItem("/reports/dividends", portfolioGroup.items),
    ).not.toBe(illiquid);
  });
});

describe("isCaptainNavActiveInGroup", () => {
  it("highlights Berichte on each report route and nowhere else in Portfolio", () => {
    const { portfolioGroup, reports } = requireReportsItem();
    const fleet = portfolioGroup.items.find((item) => item.href === "/fleet");
    if (!fleet) throw new Error("Fleet nav item missing");

    expect(
      isCaptainNavActiveInGroup("/reports/closed", reports, portfolioGroup),
    ).toBe(true);
    expect(
      isCaptainNavActiveInGroup("/reports/closed", fleet, portfolioGroup),
    ).toBe(false);
    expect(
      isCaptainNavActiveInGroup("/reports/dividends", reports, portfolioGroup),
    ).toBe(true);
    expect(isCaptainNavActiveInGroup("/fleet", reports, portfolioGroup)).toBe(
      false,
    );
  });

  it("highlights Budget only in Household group", () => {
    const { householdGroup, budget } = requireHouseholdGroup();
    const { portfolioGroup, reports } = requireReportsItem();

    expect(isCaptainNavActiveInGroup("/budget", budget, householdGroup)).toBe(
      true,
    );
    expect(isCaptainNavActiveInGroup("/budget", reports, portfolioGroup)).toBe(
      false,
    );
  });
});

describe("isCaptainNavActive", () => {
  it("respects exact matching for the Übersicht dashboards", () => {
    const wealth = captainNavGroups[0].items[0];
    expect(wealth.href).toBe("/bridge/wealth");
    expect(isCaptainNavActive("/bridge/wealth", wealth)).toBe(true);
    expect(isCaptainNavActive("/bridge/wealth/extra", wealth)).toBe(false);
    expect(isCaptainNavActive("/bridge", wealth)).toBe(false);
  });

  it("lights the phone Übersicht tab on both dashboards", () => {
    const home = captainMobileNav[0];
    expect(home.href).toBe("/bridge");
    expect(isCaptainNavActive("/bridge", home)).toBe(true);
    expect(isCaptainNavActive("/bridge/wealth", home)).toBe(true);
    expect(isCaptainNavActive("/bridge/household", home)).toBe(true);
    expect(isCaptainNavActive("/accounts", home)).toBe(false);
  });

  it("allows nested Fleet routes", () => {
    const portfolio = captainNavGroups.find((g) => g.id === "portfolio");
    const fleet = portfolio?.items.find((item) => item.href === "/fleet");
    expect(fleet).toBeDefined();
    if (!fleet) return;
    expect(isCaptainNavActive("/fleet", fleet)).toBe(true);
    expect(isCaptainNavActive("/fleet/position/abc", fleet)).toBe(true);
  });
});

describe("captainNavGroups", () => {
  it("places Accounts under command, just below Overview", () => {
    expect(captainNavGroups.map((group) => group.id)).toEqual([
      "command",
      "portfolio",
      "household",
    ]);
    const command = captainNavGroups.find((group) => group.id === "command");
    const portfolio = captainNavGroups.find(
      (group) => group.id === "portfolio",
    );
    // „Übersicht“ heads its two dashboards, then Konten (2026-12-21).
    expect(command?.label).toBe(enMessages.nav.groups.overview);
    expect(command?.items.map((item) => item.href)).toEqual([
      "/bridge/wealth",
      "/bridge/household",
      "/accounts",
    ]);
    expect(portfolio?.items.map((item) => item.href)).toEqual([
      "/radar",
      "/fleet",
      "/log",
      "/accounts?view=illiquid",
      "/reports",
    ]);
    const household = captainNavGroups.find(
      (group) => group.id === "household",
    );
    expect(household?.items.map((item) => item.href)).toEqual([
      "/budget/spend",
      "/cash",
      "/budget/contracts",
      "/budget",
      "/budget/goals",
      "/budget/intelligence",
      "/budget/rules",
    ]);
    expect(command?.items.find((item) => item.href === "/accounts")?.icon).toBe(
      Landmark,
    );
    expect(portfolio?.items.find((item) => item.href === "/log")?.icon).toBe(
      ArrowDownUp,
    );
    expect(
      portfolio?.items.find((item) => item.href === "/accounts?view=illiquid")
        ?.icon,
    ).toBe(Gem);
    expect(
      household?.items.find((item) => item.href === "/budget/contracts")?.icon,
    ).toBe(FileSignature);
    expect(
      household?.items.find((item) => item.href === "/budget/rules")?.icon,
    ).toBe(ListChecks);
    expect(
      household?.items.find((item) => item.href === "/budget/spend")?.icon,
    ).toBe(ReceiptText);
    expect(household?.items.find((item) => item.href === "/cash")?.icon).toBe(
      Wallet,
    );
    expect(
      household?.items.find((item) => item.href === "/budget/spend")?.label,
    ).toBe(enMessages.nav.items.spend);
    expect(
      buildCaptainNavGroups(createCaptainNavTranslator(deMessages.nav))
        .find((group) => group.id === "household")
        ?.items.find((item) => item.href === "/budget/spend")?.label,
    ).toBe("Ausgaben");
    expect(
      buildCaptainNavGroups(createCaptainNavTranslator(deMessages.nav))
        .find((group) => group.id === "household")
        ?.items.find((item) => item.href === "/budget/intelligence")?.label,
    ).toBe("Einblicke");
    expect(
      buildCaptainNavGroups(createCaptainNavTranslator(deMessages.nav))
        .find((group) => group.id === "household")
        ?.items.find((item) => item.href === "/cash")?.label,
    ).toBe("Portemonnaie");
    const reports = portfolio?.items.find((item) => item.href === "/reports");
    expect(reports?.icon).toBe(ChartNoAxesColumn);
    expect(reports?.label).toBe(enMessages.nav.items.reports);
    expect(
      buildCaptainNavGroups(createCaptainNavTranslator(deMessages.nav))
        .find((group) => group.id === "portfolio")
        ?.items.find((item) => item.href === "/reports")?.label,
    ).toBe("Berichte");
  });
});

describe("captainMobileNav", () => {
  it("promotes Accounts, Holdings, and Spend as primary tabs", () => {
    expect(captainMobileNav).toHaveLength(4);
    expect(captainMobileNav.map((item) => item.href)).toEqual([
      "/bridge",
      "/accounts",
      "/fleet",
      "/budget/spend",
    ]);
    // Labels come from messages/en.json nav.items — not hard-coded product copy.
    expect(captainMobileNav.map((item) => item.label)).toEqual([
      enMessages.nav.items.home,
      enMessages.nav.items.accounts,
      enMessages.nav.items.fleet,
      enMessages.nav.items.spend,
    ]);
    expect(
      captainMobileNav.find((item) => item.href === "/accounts")?.icon,
    ).toBe(Landmark);
    expect(
      captainMobileNav.find((item) => item.href === "/budget/spend")?.icon,
    ).toBe(ReceiptText);
  });

  it("uses short German tab labels", () => {
    const deNav = buildCaptainMobileNav(
      createCaptainNavTranslator(deMessages.nav),
    );
    expect(deNav.map((item) => item.label)).toEqual([
      "Übersicht",
      "Konten",
      "Finanzwerte",
      "Ausgaben",
    ]);
  });

  it("uses Anlagen as the German portfolio group label", () => {
    const deGroups = buildCaptainNavGroups(
      createCaptainNavTranslator(deMessages.nav),
    );
    expect(deGroups.find((group) => group.id === "portfolio")?.label).toBe(
      "Anlagen",
    );
    expect(
      deGroups
        .find((group) => group.id === "portfolio")
        ?.items.find((item) => item.href === "/accounts?view=illiquid")?.label,
    ).toBe("Sachwerte");
  });
});

describe("isCaptainHouseholdPath", () => {
  it("is true for Budget, Actuals, and Budget AI routes", () => {
    expect(isCaptainHouseholdPath("/budget")).toBe(true);
    expect(isCaptainHouseholdPath("/budget/spend")).toBe(true);
    expect(isCaptainHouseholdPath("/cash")).toBe(true);
    expect(isCaptainHouseholdPath("/budget/intelligence")).toBe(true);
    expect(isCaptainHouseholdPath("/budget/goals")).toBe(true);
    expect(isCaptainHouseholdPath("/budget/")).toBe(true);
  });

  it("is false for portfolio routes", () => {
    expect(isCaptainHouseholdPath("/bridge")).toBe(false);
    expect(isCaptainHouseholdPath("/log")).toBe(false);
    expect(isCaptainHouseholdPath("/fleet")).toBe(false);
  });
});

describe("captainProfileMenuNavItems", () => {
  it("lists the full account catalog in stable order", () => {
    expect(captainProfileMenu.map((item) => item.id)).toEqual([
      "profile",
      "security",
      "billing",
      "household",
      "import",
      "calculators",
      "integrations",
      "connectedApps",
      "support",
      "recommend",
    ]);
  });

  it("opens the calculators from the account menu, not the sidebar", () => {
    const calculators = captainProfileMenu.find((i) => i.id === "calculators");
    expect(calculators?.href).toBe("/calculators");
    expect(calculators?.label).toBe(enMessages.nav.items.calculators);
    expect(calculators?.visibility).toBe("always");
    expect(
      partitionCaptainProfileMenu(captainProfileMenu).primary.map((i) => i.id),
    ).toContain("calculators");
    // ⌘K builds rows from nav groups + profile items: no href may be in both.
    const navHrefs = new Set(
      captainNavGroups.flatMap((group) => group.items.map((item) => item.href)),
    );
    expect(navHrefs.has("/calculators")).toBe(false);
    expect(captainProfileMenu.filter((i) => navHrefs.has(i.href))).toEqual([]);
  });

  it("uses calm import label and billing deep-link source", () => {
    const importItem = captainProfileMenu.find((i) => i.id === "import");
    const billing = captainProfileMenu.find((i) => i.id === "billing");
    expect(importItem?.label).toBe(enMessages.nav.items.importData);
    // ⌘K only: page headers and empty states carry Import.
    const { primary, connections } =
      partitionCaptainProfileMenu(captainProfileMenu);
    expect(importItem?.menuGroup).toBe("palette");
    expect(primary.map((i) => i.id)).not.toContain("import");
    expect(connections.map((i) => i.id)).not.toContain("import");
    expect(billing?.href).toContain("source=account_menu");
    expect(billing?.visibility).toBe("saas");
  });

  it("filters Plan for SaaS and Support for sovereign", () => {
    const saas = filterCaptainProfileMenuNavItems(captainProfileMenu, {
      isSaas: true,
      showSovereignSupport: false,
    });
    expect(saas.map((i) => i.id)).toContain("billing");
    expect(saas.map((i) => i.id)).toContain("recommend");
    expect(saas.map((i) => i.id)).not.toContain("support");

    const sovereign = filterCaptainProfileMenuNavItems(captainProfileMenu, {
      isSaas: false,
      showSovereignSupport: true,
    });
    expect(sovereign.map((i) => i.id)).not.toContain("billing");
    expect(sovereign.map((i) => i.id)).not.toContain("recommend");
    expect(sovereign.map((i) => i.id)).toContain("support");

    const always = filterCaptainProfileMenuNavItems(captainProfileMenu, {
      isSaas: false,
      showSovereignSupport: false,
      mcpConnectorEnabled: true,
    });
    expect(always.map((i) => i.id)).toEqual([
      "profile",
      "security",
      "household",
      "import",
      "calculators",
      "integrations",
      "connectedApps",
    ]);
  });

  it("drops the MCP row while the connector is off", () => {
    const off = filterCaptainProfileMenuNavItems(captainProfileMenu, {
      isSaas: true,
      showSovereignSupport: false,
      mcpConnectorEnabled: false,
    });
    expect(off.map((i) => i.id)).not.toContain("connectedApps");
  });
});

describe("captainMobileMoreGroups", () => {
  it("lists every sidebar link, including the four bottom tabs", () => {
    expect(captainMobileMoreGroups.map((group) => group.id)).toEqual([
      "command",
      "household",
      "portfolio",
    ]);
    const hrefs = captainMobileMoreGroups.flatMap((group) =>
      group.items.map((item) => item.href),
    );

    expect(hrefs.slice(0, 3)).toEqual([
      "/bridge/wealth",
      "/bridge/household",
      "/accounts",
    ]);
    expect(hrefs).toContain("/fleet");
    expect(hrefs).toContain("/budget/spend");
    expect(hrefs).toContain("/cash");
    expect(hrefs).toContain("/accounts?view=illiquid");
    expect(hrefs).toContain("/budget");
    expect(hrefs).toContain("/log");
    expect(hrefs).toContain("/radar");
    expect(hrefs).toContain("/budget/intelligence");
    expect(hrefs).toContain("/budget/contracts");
    expect(hrefs).toContain("/reports");
    expect(hrefs).not.toContain("/reports/closed");
    expect(hrefs).not.toContain("/settings/profile");
    expect(hrefs).not.toContain("/settings/integrations");
    expect(hrefs.some((href) => href.startsWith("/import"))).toBe(false);
  });
});

describe("isCaptainMobileMoreActive", () => {
  it("is true for hamburger overflow routes only", () => {
    expect(isCaptainMobileMoreActive("/budget", captainMobileMoreGroups)).toBe(
      true,
    );
    expect(isCaptainMobileMoreActive("/help", captainMobileMoreGroups)).toBe(
      true,
    );
    expect(isCaptainMobileMoreActive("/ops", captainMobileMoreGroups)).toBe(
      true,
    );
    expect(isCaptainMobileMoreActive("/log", captainMobileMoreGroups)).toBe(
      true,
    );
    expect(isCaptainMobileMoreActive("/radar", captainMobileMoreGroups)).toBe(
      true,
    );
    expect(
      isCaptainMobileMoreActive(
        "/budget/intelligence",
        captainMobileMoreGroups,
      ),
    ).toBe(true);
    expect(
      isCaptainMobileMoreActive("/reports/closed", captainMobileMoreGroups),
    ).toBe(true);
    expect(isCaptainMobileMoreActive("/import", captainMobileMoreGroups)).toBe(
      false,
    );
    expect(
      isCaptainMobileMoreActive("/settings/profile", captainMobileMoreGroups),
    ).toBe(false);
  });

  it("is true for the illiquid accounts view", () => {
    expect(
      isCaptainMobileMoreActive(
        "/accounts",
        captainMobileMoreGroups,
        "view=illiquid",
      ),
    ).toBe(true);
  });

  it("lists the four bottom tabs in the menu", () => {
    // The Übersicht tab's two views are in the menu.
    expect(
      isCaptainMobileMoreActive("/bridge/wealth", captainMobileMoreGroups),
    ).toBe(true);
    expect(
      isCaptainMobileMoreActive("/accounts", captainMobileMoreGroups),
    ).toBe(true);
    expect(
      isCaptainMobileMoreActive("/budget/spend", captainMobileMoreGroups),
    ).toBe(true);
    expect(isCaptainMobileMoreActive("/fleet", captainMobileMoreGroups)).toBe(
      true,
    );
  });
});

describe("isCaptainMobileTabRoot / stack Back", () => {
  it("keeps hamburger on the four phone tab roots", () => {
    expect(isCaptainMobileTabRoot("/bridge")).toBe(true);
    expect(isCaptainMobileTabRoot("/bridge/")).toBe(true);
    expect(isCaptainMobileTabRoot("/accounts")).toBe(true);
    expect(isCaptainMobileTabRoot("/accounts", "person=me")).toBe(true);
    expect(isCaptainMobileTabRoot("/fleet")).toBe(true);
    expect(isCaptainMobileTabRoot("/fleet", "view=cash")).toBe(true);
    expect(isCaptainMobileTabRoot("/budget/spend")).toBe(true);
    expect(isCaptainMobileTabRoot("/budget/spend", "year=2026&month=9")).toBe(
      true,
    );
    expect(isCaptainMobileStackBackRoute("/bridge")).toBe(false);
    // Übersicht's dashboards are that tab's roots, not stacked pages.
    expect(isCaptainMobileTabRoot("/bridge/wealth")).toBe(true);
    expect(isCaptainMobileTabRoot("/bridge/household", "person=me")).toBe(true);
    expect(isCaptainMobileStackBackRoute("/bridge/household")).toBe(false);
  });

  it("uses Back on overflow, settings, help, import, and illiquid", () => {
    expect(isCaptainMobileStackBackRoute("/budget")).toBe(true);
    expect(isCaptainMobileStackBackRoute("/budget/rules")).toBe(true);
    expect(isCaptainMobileStackBackRoute("/budget/contracts")).toBe(true);
    expect(isCaptainMobileStackBackRoute("/cash")).toBe(true);
    expect(isCaptainMobileStackBackRoute("/budget/intelligence")).toBe(true);
    expect(isCaptainMobileStackBackRoute("/budget/goals")).toBe(true);
    expect(isCaptainMobileStackBackRoute("/log")).toBe(true);
    expect(isCaptainMobileStackBackRoute("/radar")).toBe(true);
    expect(isCaptainMobileStackBackRoute("/reports/closed")).toBe(true);
    expect(isCaptainMobileStackBackRoute("/help")).toBe(true);
    expect(isCaptainMobileStackBackRoute("/settings/profile")).toBe(true);
    expect(isCaptainMobileStackBackRoute("/settings/security")).toBe(true);
    expect(isCaptainMobileStackBackRoute("/import")).toBe(true);
    expect(isCaptainMobileTabRoot("/accounts", "view=illiquid")).toBe(false);
    expect(isCaptainMobileStackBackRoute("/accounts", "view=illiquid")).toBe(
      true,
    );
  });
});

describe("account menu", () => {
  it("puts sign-in on its own row, apps into Connections, import in ⌘K only, calculators last", () => {
    const menu = partitionCaptainProfileMenu(
      filterCaptainProfileMenuNavItems(captainProfileMenu, {
        isSaas: true,
        showSovereignSupport: false,
        mcpConnectorEnabled: true,
      }),
    );
    expect(menu.primary.map((item) => item.id)).toEqual([
      "profile",
      "security",
      "billing",
      "household",
      "calculators",
    ]);
    expect(menu.primary.map((item) => item.href)).toEqual([
      "/settings/profile",
      "/settings/security",
      expect.stringContaining("/settings/billing"),
      "/settings/household",
      "/calculators",
    ]);
    expect(menu.connections.map((item) => item.id)).toEqual([
      "integrations",
      "connectedApps",
    ]);
    expect(menu.support).toEqual([]);
    expect(menu.recommend.map((item) => item.id)).toEqual(["recommend"]);
    expect(menu.primary.find((item) => item.id === "profile")?.label).toBe(
      "Profile",
    );
    expect(menu.primary.find((item) => item.id === "security")?.label).toBe(
      "Security",
    );
  });
});
