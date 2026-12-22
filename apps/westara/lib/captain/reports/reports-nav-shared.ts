import {
  Archive,
  ChartColumnIncreasing,
  type LucideIcon,
  Percent,
  Scale,
  TrendingUp,
} from "lucide-react";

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

/** Tab metadata — labels resolved via `useReportsCopy().nav`. */
export const REPORTS_NAV_TABS = REPORTS_NAV_ITEMS.map(({ id, href, icon }) => ({
  id,
  href,
  icon,
}));

export function reportsNavIcon(tabId: ReportsNavTabId): LucideIcon {
  const item = REPORTS_NAV_ITEMS.find((entry) => entry.id === tabId);
  if (!item) throw new Error(`Unknown reports nav tab: ${tabId}`);
  return item.icon;
}

export function reportsNavTabIsActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
