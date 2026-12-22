import { buildSettingsBillingHref } from "@captain/billing-shared";
import type { LucideIcon } from "lucide-react";
import {
  Calculator,
  CalendarRange,
  CandlestickChart,
  ChartColumnIncreasing,
  CreditCard,
  FileSpreadsheet,
  Gift,
  HandCoins,
  Heart,
  Home,
  Landmark,
  LayoutDashboard,
  ListFilter,
  NotebookText,
  Package,
  Plug,
  Radar,
  Repeat,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  UserRound,
  Wallet,
} from "lucide-react";
import type { CaptainNavTranslator } from "@/lib/captain/nav/captain-nav-messages";

export type CaptainNavGroupId = "command" | "household" | "portfolio";

export type CaptainNavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
};

/**
 * Account / settings destinations — one catalog for profile sheet, dropdown,
 * and command palette (mobile + desktop parity).
 */
export type CaptainProfileMenuVisibility =
  | "always"
  | "saas"
  | "sovereignSupport"
  /** MCP connector — only when the connector is switched on. */
  | "mcpConnector";

/**
 * Account-menu cluster. Absent rows stay on the main list.
 * `palette`: found in ⌘K only. Import's visible home is page headers and
 * empty states.
 */
export type CaptainProfileMenuGroup = "connections" | "palette";

export type CaptainProfileMenuItem = CaptainNavItem & {
  id: string;
  testId?: string;
  visibility: CaptainProfileMenuVisibility;
  menuGroup?: CaptainProfileMenuGroup;
};

export type CaptainNavGroup = {
  id: CaptainNavGroupId;
  label?: string;
  items: CaptainNavItem[];
};

type CaptainNavItemDef = {
  href: string;
  labelKey: string;
  icon: LucideIcon;
  exact?: boolean;
};

type CaptainProfileMenuItemDef = {
  id: string;
  href: string;
  labelKey: string;
  icon: LucideIcon;
  testId?: string;
  visibility?: CaptainProfileMenuVisibility;
  menuGroup?: CaptainProfileMenuGroup;
  exact?: boolean;
};

type CaptainNavGroupDef = {
  id: CaptainNavGroupId;
  /** Omit for a top-level item row with no category heading. */
  labelKey?: string;
  items: CaptainNavItemDef[];
};

const CAPTAIN_NAV_GROUP_DEFS: CaptainNavGroupDef[] = [
  /*
   * „Übersicht“ is a heading, not a page (2026-12-21): its two
   * dashboards, then Konten. `/bridge` opens one of the dashboards.
   */
  {
    id: "command",
    labelKey: "overview",
    items: [
      {
        href: "/bridge/wealth",
        labelKey: "wealthDashboard",
        icon: TrendingUp,
        exact: true,
      },
      {
        href: "/bridge/household",
        labelKey: "householdDashboard",
        icon: Home,
        exact: true,
      },
      { href: "/accounts", labelKey: "accounts", icon: Landmark },
    ],
  },
  {
    id: "portfolio",
    labelKey: "portfolio",
    items: [
      {
        href: "/radar",
        labelKey: "radar",
        icon: Radar,
      },
      {
        href: "/fleet",
        labelKey: "fleet",
        icon: CandlestickChart,
      },
      {
        href: "/log",
        labelKey: "logbook",
        icon: NotebookText,
      },
      {
        href: "/accounts?view=illiquid",
        labelKey: "illiquid",
        icon: Package,
      },
      {
        href: "/reports",
        labelKey: "reports",
        icon: ChartColumnIncreasing,
      },
    ],
  },
  {
    id: "household",
    labelKey: "household",
    items: [
      {
        href: "/budget/spend",
        labelKey: "spend",
        icon: HandCoins,
        exact: true,
      },
      {
        href: "/cash",
        labelKey: "portemonnaie",
        icon: Wallet,
        exact: true,
      },
      {
        href: "/budget/contracts",
        labelKey: "contracts",
        icon: Repeat,
        exact: true,
      },
      { href: "/budget", labelKey: "budget", icon: CalendarRange, exact: true },
      {
        href: "/budget/goals",
        labelKey: "goals",
        icon: Target,
        exact: true,
      },
      {
        href: "/budget/intelligence",
        labelKey: "budgetAi",
        icon: Sparkles,
        exact: true,
      },
      {
        href: "/budget/rules",
        labelKey: "rules",
        icon: ListFilter,
        exact: true,
      },
    ],
  },
];

/**
 * Canonical account menu rows (order = visual order).
 * Filter SaaS / sovereign rows via `filterCaptainProfileMenuNavItems`.
 */
const CAPTAIN_PROFILE_MENU_ITEM_DEFS: CaptainProfileMenuItemDef[] = [
  {
    id: "profile",
    href: "/settings/profile",
    labelKey: "profile",
    icon: UserRound,
    testId: "captain-account-menu-profile",
  },
  {
    id: "security",
    href: "/settings/security",
    labelKey: "security",
    icon: ShieldCheck,
    testId: "captain-account-menu-security",
  },
  // App focus lives as an inline segment in the account menu (like theme/language),
  // not a settings deep-link row.
  {
    id: "billing",
    href: buildSettingsBillingHref({ source: "account_menu" }),
    labelKey: "billingSettings",
    icon: CreditCard,
    visibility: "saas",
    testId: "captain-profile-menu-change-plan",
  },
  {
    id: "household",
    href: "/settings/household",
    labelKey: "householdSettings",
    icon: Home,
  },
  {
    id: "import",
    href: "/import",
    labelKey: "importData",
    icon: FileSpreadsheet,
    testId: "captain-profile-menu-import",
    menuGroup: "palette",
  },
  {
    id: "calculators",
    href: "/calculators",
    labelKey: "calculators",
    icon: Calculator,
    testId: "captain-account-menu-calculators",
  },
  {
    id: "integrations",
    href: "/settings/integrations",
    labelKey: "integrations",
    icon: Plug,
    menuGroup: "connections",
  },
  {
    id: "connectedApps",
    href: "/settings/connected-apps",
    labelKey: "connectedApps",
    icon: Plug,
    visibility: "mcpConnector",
    menuGroup: "connections",
  },
  {
    id: "support",
    href: "/settings/support",
    labelKey: "supportProject",
    icon: Heart,
    visibility: "sovereignSupport",
  },
  {
    id: "recommend",
    href: "/settings/recommend",
    labelKey: "recommendWestara",
    icon: Gift,
    visibility: "saas",
    testId: "captain-profile-menu-recommend",
  },
];

const CAPTAIN_MOBILE_NAV_ITEM_DEFS: CaptainNavItemDef[] = [
  // Übersicht tab: active on both dashboards; CaptainMobileNav links it
  // straight to the one `/bridge` would open (useBridgeHomeHref).
  { href: "/bridge", labelKey: "home", icon: LayoutDashboard },
  { href: "/accounts", labelKey: "accounts", icon: Landmark },
  { href: "/fleet", labelKey: "fleet", icon: CandlestickChart },
  {
    href: "/budget/spend",
    labelKey: "spend",
    icon: HandCoins,
    exact: true,
  },
];

/** Hamburger overflow order — Budget first, then portfolio (Berichte last). */
const MOBILE_OVERFLOW_GROUP_ORDER: CaptainNavGroupId[] = [
  "command",
  "household",
  "portfolio",
];

function mapNavItemDef(
  item: CaptainNavItemDef,
  t: CaptainNavTranslator,
): CaptainNavItem {
  return {
    href: item.href,
    label: t("items", item.labelKey),
    icon: item.icon,
    exact: item.exact,
  };
}

function mapNavGroupDef(
  group: CaptainNavGroupDef,
  t: CaptainNavTranslator,
): CaptainNavGroup {
  return {
    id: group.id,
    label: group.labelKey ? t("groups", group.labelKey) : undefined,
    items: group.items.map((item) => mapNavItemDef(item, t)),
  };
}

export function buildCaptainNavGroups(
  t: CaptainNavTranslator,
): CaptainNavGroup[] {
  return CAPTAIN_NAV_GROUP_DEFS.map((group) => mapNavGroupDef(group, t));
}

function mapProfileMenuItemDef(
  item: CaptainProfileMenuItemDef,
  t: CaptainNavTranslator,
): CaptainProfileMenuItem {
  return {
    id: item.id,
    href: item.href,
    label: t("items", item.labelKey),
    icon: item.icon,
    exact: item.exact,
    testId: item.testId,
    visibility: item.visibility ?? "always",
    menuGroup: item.menuGroup,
  };
}

export type PartitionedCaptainProfileMenu = {
  /** Profile, security, plan, household, calculators. */
  primary: CaptainProfileMenuItem[];
  /** Integrations, connected apps, import. */
  connections: CaptainProfileMenuItem[];
  /** Sovereign support, when the catalog includes it. */
  support: CaptainProfileMenuItem[];
  recommend: CaptainProfileMenuItem[];
};

/** Keep the account menu short: integrations and apps share one submenu. */
export function partitionCaptainProfileMenu(
  items: CaptainProfileMenuItem[],
): PartitionedCaptainProfileMenu {
  return {
    primary: items.filter(
      (item) =>
        item.menuGroup == null &&
        item.id !== "recommend" &&
        item.id !== "support",
    ),
    connections: items.filter((item) => item.menuGroup === "connections"),
    support: items.filter((item) => item.id === "support"),
    recommend: items.filter((item) => item.id === "recommend"),
  };
}

export function buildCaptainProfileMenuNavItems(
  t: CaptainNavTranslator,
): CaptainProfileMenuItem[] {
  return CAPTAIN_PROFILE_MENU_ITEM_DEFS.map((item) =>
    mapProfileMenuItemDef(item, t),
  );
}

/** Drop deployment-gated rows (Plan on SaaS, Support on sovereign, MCP off). */
export function filterCaptainProfileMenuNavItems(
  items: CaptainProfileMenuItem[],
  opts: {
    isSaas: boolean;
    showSovereignSupport: boolean;
    mcpConnectorEnabled?: boolean;
  },
): CaptainProfileMenuItem[] {
  return items.filter((item) => {
    if (item.visibility === "saas") return opts.isSaas;
    if (item.visibility === "sovereignSupport")
      return opts.showSovereignSupport;
    if (item.visibility === "mcpConnector") {
      return opts.mcpConnectorEnabled === true;
    }
    return true;
  });
}

export function buildCaptainMobileNav(
  t: CaptainNavTranslator,
): CaptainNavItem[] {
  return CAPTAIN_MOBILE_NAV_ITEM_DEFS.map((item) => mapNavItemDef(item, t));
}

function findNavGroupDef(id: CaptainNavGroupId) {
  const group = CAPTAIN_NAV_GROUP_DEFS.find((entry) => entry.id === id);
  if (!group) throw new Error(`Captain nav groups missing ${id}`);
  return group;
}

const householdNavGroupDef = findNavGroupDef("household");

function primaryMobileNavHrefs(): Set<string> {
  return new Set(CAPTAIN_MOBILE_NAV_ITEM_DEFS.map((item) => item.href));
}

/**
 * Phone hamburger — every sidebar link, including the four bottom tabs.
 * The bottom bar stays the habit loop. Household follows Übersicht and Konten.
 */
function buildCaptainMobileMoreGroups(
  t: CaptainNavTranslator,
): CaptainNavGroup[] {
  const byId = new Map(
    buildCaptainNavGroups(t).map((group) => [group.id, group]),
  );

  return MOBILE_OVERFLOW_GROUP_ORDER.flatMap((id) => {
    const group = byId.get(id);
    if (!group || group.items.length === 0) return [];
    return [group];
  });
}

export function buildCaptainMobileMoreGroupsTranslated(
  t: CaptainNavTranslator,
): CaptainNavGroup[] {
  return buildCaptainMobileMoreGroups(t);
}

function flattenNavItems(groups: CaptainNavGroup[]): CaptainNavItem[] {
  return groups.flatMap((group) => group.items);
}

/** Strip trailing slashes so `/budget/` matches Budget nav. */
export function normalizeCaptainPathname(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

/** Nav hrefs may include query presets — match on pathname only. */
export function captainNavHrefPath(href: string): string {
  const [path] = href.split("?");
  return path ?? href;
}

export function captainNavHrefView(href: string): string | null {
  const query = href.split("?")[1];
  if (!query) return null;
  return new URLSearchParams(query).get("view");
}

export function captainNavSearchView(
  search: string | null | undefined,
): string | null {
  if (!search) return null;
  const raw = search.startsWith("?") ? search.slice(1) : search;
  return new URLSearchParams(raw).get("view");
}

function captainNavMatchScore(
  pathname: string,
  item: CaptainNavItem,
  search?: string | null,
): number {
  const path = normalizeCaptainPathname(pathname);
  const itemPath = normalizeCaptainPathname(captainNavHrefPath(item.href));
  const itemView = captainNavHrefView(item.href);
  const currentView = captainNavSearchView(search);
  if (path !== itemPath) {
    if (item.exact) return -1;
    if (path.startsWith(`${itemPath}/`)) return itemPath.length;
    return -1;
  }
  if (itemView) {
    return currentView === itemView ? itemPath.length + 800 : -1;
  }
  if (currentView && currentView.length > 0) return -1;
  if (item.exact) return itemPath.length + 1_000;
  return itemPath.length + 500;
}

/** Pick the single best-matching item in a group (longest href wins ties). */
export function resolveCaptainNavActiveItem(
  pathname: string,
  items: CaptainNavItem[],
  search?: string | null,
): CaptainNavItem | null {
  let best: CaptainNavItem | null = null;
  let bestScore = -1;

  for (const item of items) {
    const score = captainNavMatchScore(pathname, item, search);
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  return best;
}

export function isCaptainNavActive(
  pathname: string,
  item: CaptainNavItem,
  search?: string | null,
): boolean {
  return (
    resolveCaptainNavActiveItem(pathname, [item], search)?.href === item.href
  );
}

/** One sibling in the group stays active. */
export function isCaptainNavActiveInGroup(
  pathname: string,
  item: CaptainNavItem,
  group: CaptainNavGroup,
  search?: string | null,
): boolean {
  return (
    resolveCaptainNavActiveItem(pathname, group.items, search)?.href ===
    item.href
  );
}

/** Budget + Actuals routes — hide portfolio chrome such as the quick-log FAB. */
export function isCaptainHouseholdPath(pathname: string): boolean {
  const householdItems = householdNavGroupDef.items.map((item) => ({
    href: item.href,
    label: item.labelKey,
    icon: item.icon,
    exact: item.exact,
  }));
  return resolveCaptainNavActiveItem(pathname, householdItems) !== null;
}

/** True when the current route lives in the hamburger overflow (not a bottom tab). */
export function isCaptainMobileMoreActive(
  pathname: string,
  mobileMoreGroups: CaptainNavGroup[],
  search?: string | null,
): boolean {
  const items = flattenNavItems(mobileMoreGroups);
  if (items.some((item) => isCaptainNavActive(pathname, item, search)))
    return true;
  const path = normalizeCaptainPathname(pathname);
  return (
    path === "/help" ||
    path.startsWith("/help/") ||
    path === "/ops" ||
    path.startsWith("/ops/")
  );
}

/** Übersicht's dashboards: roots of the Übersicht tab on the phone. */
const BRIDGE_DASHBOARD_TAB_ROOTS = new Set([
  "/bridge/wealth",
  "/bridge/household",
]);

/**
 * Phone tab roots — hamburger stays. These are peers of Übersicht, not children.
 * Illiquid (`?view=illiquid`) is Portfolio overflow, not the Accounts tab.
 */
export function isCaptainMobileTabRoot(
  pathname: string,
  search?: string | null,
): boolean {
  const path = normalizeCaptainPathname(pathname);
  const view = captainNavSearchView(search);
  // The Übersicht tab's two dashboards are its roots, not stacked pages.
  if (BRIDGE_DASHBOARD_TAB_ROOTS.has(path)) return true;
  for (const href of primaryMobileNavHrefs()) {
    const itemPath = normalizeCaptainPathname(captainNavHrefPath(href));
    if (path !== itemPath) continue;
    if (itemPath === "/accounts" && view === "illiquid") return false;
    return true;
  }
  return false;
}

/** Overflow / nested phone routes — left control is Back, not the hamburger. */
export function isCaptainMobileStackBackRoute(
  pathname: string,
  search?: string | null,
): boolean {
  return !isCaptainMobileTabRoot(pathname, search);
}

export function getCaptainNavGroupDefs() {
  return CAPTAIN_NAV_GROUP_DEFS;
}
