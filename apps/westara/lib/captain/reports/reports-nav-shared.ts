import {
  Archive,
  ChartColumnIncreasing,
  LayoutGrid,
  type LucideIcon,
  Percent,
  Scale,
  TrendingUp,
} from "lucide-react";

import {
  type CaptainFocus,
  shouldHideInvestmentNav,
} from "@/lib/captain/core/captain-focus-shared";

export const REPORTS_NAV_TAB_IDS = [
  "realized",
  "closed",
  "dividends",
  "aum",
  "benchmarks",
] as const;

export type ReportsNavTabId = (typeof REPORTS_NAV_TAB_IDS)[number];

type ReportsNavItemDef = {
  id: ReportsNavTabId;
  href: string;
  icon: LucideIcon;
  /** Key under `nav.items` in captain nav messages. */
  captainLabelKey: string;
};

/** Single source for Berichte icons — sidebar, page tabs, and page shells. */
export const REPORTS_NAV_ITEMS = [
  {
    id: "realized",
    href: "/reports/realized",
    icon: TrendingUp,
    captainLabelKey: "realized",
  },
  {
    id: "closed",
    href: "/reports/closed",
    icon: Archive,
    captainLabelKey: "closed",
  },
  {
    id: "dividends",
    href: "/reports/dividends",
    icon: Percent,
    captainLabelKey: "dividends",
  },
  {
    id: "aum",
    href: "/reports/aum",
    icon: ChartColumnIncreasing,
    captainLabelKey: "yearEndAum",
  },
  {
    id: "benchmarks",
    href: "/reports/benchmarks",
    icon: Scale,
    captainLabelKey: "benchmarks",
  },
] as const satisfies ReadonlyArray<ReportsNavItemDef>;

export type ReportsTabId = "all" | ReportsNavTabId;

type ReportsNavTab = { id: ReportsTabId; href: string; icon: LucideIcon };

/** `/reports` with every PDF, then one tab per report page. */
export const REPORTS_NAV_TABS: readonly ReportsNavTab[] = [
  { id: "all", href: "/reports", icon: LayoutGrid },
  ...REPORTS_NAV_ITEMS.map(({ id, href, icon }) => ({ id, href, icon })),
];

/** Report pages about investments. Haushalt focus leaves them out. */
const INVESTMENT_TABS = new Set<ReportsTabId>([
  "realized",
  "closed",
  "dividends",
  "benchmarks",
]);

export function reportsTabShownInFocus(
  id: ReportsTabId,
  focus: CaptainFocus,
): boolean {
  return !shouldHideInvestmentNav(focus) || !INVESTMENT_TABS.has(id);
}

export function reportsNavIcon(tabId: ReportsNavTabId): LucideIcon {
  const item = REPORTS_NAV_ITEMS.find((entry) => entry.id === tabId);
  if (!item) throw new Error(`Unknown reports nav tab: ${tabId}`);
  return item.icon;
}

export function reportsNavTabIsActive(pathname: string, href: string) {
  if (href === "/reports") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}
