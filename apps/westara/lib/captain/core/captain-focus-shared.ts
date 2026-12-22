/** Client-safe captain focus — visibility preference, not feature entitlement. */

import type {
  CaptainNavGroup,
  CaptainNavItem,
} from "@/lib/captain/nav/captain-nav";

export const CAPTAIN_FOCUS_VALUES = [
  "unified",
  "household",
  "portfolio",
] as const;

export type CaptainFocus = (typeof CAPTAIN_FOCUS_VALUES)[number];

export const DEFAULT_CAPTAIN_FOCUS: CaptainFocus = "unified";

/** Investment views hidden in household focus — Accounts stays (cash/bank hub). */
const COMMAND_INVESTMENT_HREFS = new Set([
  "/radar",
  "/fleet",
  "/log",
  "/reports",
]);

const MOBILE_MORE_INVESTMENT_HREFS = new Set([
  "/radar",
  "/fleet",
  "/log",
  "/reports",
]);

/** Haushalt dashboard — hidden in portfolio focus, like the household chapter. */
const HOUSEHOLD_DASHBOARD_HREF = "/bridge/household";

/** Primary mobile tabs that are budget/spending (hidden in portfolio focus). */
const MOBILE_BUDGET_HREFS = new Set(["/budget/spend"]);

export function normalizeCaptainFocus(
  value: string | null | undefined,
): CaptainFocus {
  if (value === "household" || value === "portfolio") return value;
  return DEFAULT_CAPTAIN_FOCUS;
}

/** Hide Holdings / Radar / Activity (not Accounts) when focus is Budget. */
export function shouldHideInvestmentNav(focus: CaptainFocus): boolean {
  return focus === "household";
}

/** Hide Budget / Actuals / Budget AI / Rules when focus is Portfolio. */
export function shouldHideHouseholdNav(focus: CaptainFocus): boolean {
  return focus === "portfolio";
}

/** Übersicht wealth chapter (Gesamt, sleeves, mix, allocation). */
export function shouldShowBridgeInvestmentChrome(focus: CaptainFocus): boolean {
  return !shouldHideInvestmentNav(focus);
}

/** Übersicht household chapter (cashflow, household overview, Ist activity). */
export function shouldShowBridgeHouseholdChrome(focus: CaptainFocus): boolean {
  return !shouldHideHouseholdNav(focus);
}

export type CaptainBarKpiMode = "full" | "hidden" | "netWorth";

function captainPathname(pathname: string): string {
  return pathname.split("?")[0] ?? pathname;
}

export function isCaptainBridgeRoute(pathname: string): boolean {
  const path = captainPathname(pathname);
  return path === "/bridge" || path.startsWith("/bridge/");
}

/** Main Accounts registry (owns the Net Worth ring — Sachwerte does not). */
export function isCaptainAccountsRegistryRoute(pathname: string): boolean {
  const [path = "", query = ""] = pathname.split("?");
  if (path !== "/accounts" && !path.startsWith("/accounts/")) return false;
  if (!query) return true;
  return new URLSearchParams(query).get("view") !== "illiquid";
}

/** Budget pages (Plan, Ausgaben, …) — household work surfaces. */
export function isCaptainBudgetRoute(pathname: string): boolean {
  const path = captainPathname(pathname);
  return path === "/budget" || path.startsWith("/budget/");
}

/**
 * Sticky-bar KPI pulse. Household focus is Vermögen only on every route.
 * Budget pages are Vermögen only in every focus (no Today / allocation over
 * household work). Übersicht and the Accounts registry otherwise hide the
 * strip (both pages own a wealth ring); other routes keep Today / AUM /
 * allocation.
 */
export function resolveCaptainBarKpiMode(
  pathname: string,
  focus: CaptainFocus,
): CaptainBarKpiMode {
  if (focus === "household") return "netWorth";
  if (isCaptainBudgetRoute(pathname)) return "netWorth";
  if (isCaptainBridgeRoute(pathname)) return "hidden";
  if (isCaptainAccountsRegistryRoute(pathname)) return "hidden";
  return "full";
}

export function filterCaptainNavGroups(
  groups: CaptainNavGroup[],
  focus: CaptainFocus,
): CaptainNavGroup[] {
  if (focus === "unified") return groups;

  if (shouldHideInvestmentNav(focus)) {
    return groups
      .map((group) => {
        // Portfolio holdings/radar/activity hide in household focus;
        // Overview + Accounts stay (cash/bank hub).
        if (group.id === "portfolio" || group.id === "command") {
          const items = group.items.filter(
            (item) => !COMMAND_INVESTMENT_HREFS.has(item.href),
          );
          if (items.length === 0) return null;
          return { ...group, items };
        }
        return group;
      })
      .filter((group): group is CaptainNavGroup => group != null);
  }

  if (shouldHideHouseholdNav(focus)) {
    // Portfolio focus: drop budget/household tools; keep Overview and portfolio (Berichte included).
    return groups
      .map((group) => {
        if (group.id === "household") return null;
        if (group.id === "command") {
          return {
            ...group,
            items: group.items.filter(
              (item) => item.href !== HOUSEHOLD_DASHBOARD_HREF,
            ),
          };
        }
        return group;
      })
      .filter((group): group is CaptainNavGroup => group != null);
  }

  return groups;
}

export function filterCaptainMobileNav(
  items: CaptainNavItem[],
  focus: CaptainFocus,
): CaptainNavItem[] {
  if (focus === "unified") return items;
  if (shouldHideInvestmentNav(focus)) {
    return items.filter((item) => item.href !== "/fleet");
  }
  if (shouldHideHouseholdNav(focus)) {
    return items.filter((item) => !MOBILE_BUDGET_HREFS.has(item.href));
  }
  return items;
}

export function filterCaptainMobileMoreGroups(
  groups: CaptainNavGroup[],
  focus: CaptainFocus,
): CaptainNavGroup[] {
  if (focus === "unified") return groups;

  if (shouldHideInvestmentNav(focus)) {
    return groups
      .map((group) => {
        if (group.id === "portfolio") {
          const items = group.items.filter(
            (item) => !MOBILE_MORE_INVESTMENT_HREFS.has(item.href),
          );
          if (items.length === 0) return null;
          return { ...group, items };
        }
        return group;
      })
      .filter((group): group is CaptainNavGroup => group != null);
  }

  if (shouldHideHouseholdNav(focus)) {
    return groups
      .map((group) => {
        if (group.id === "household") return null;
        if (group.id === "command") {
          return {
            ...group,
            items: group.items.filter(
              (item) => item.href !== HOUSEHOLD_DASHBOARD_HREF,
            ),
          };
        }
        return group;
      })
      .filter((group): group is CaptainNavGroup => group != null);
  }

  return groups;
}
