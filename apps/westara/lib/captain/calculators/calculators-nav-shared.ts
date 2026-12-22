import { Compass, Landmark, type LucideIcon, Sprout } from "lucide-react";

/** Calculators tabs, in rail order. FIRE stays first (the /calculators index). */
export const CALCULATORS_NAV_ITEMS = [
  { id: "fire", href: "/calculators/fire", icon: Compass },
  { id: "loan", href: "/calculators/loan", icon: Landmark },
  { id: "investment", href: "/calculators/investment", icon: Sprout },
] as const satisfies ReadonlyArray<{
  id: string;
  href: string;
  icon: LucideIcon;
}>;

export type CalculatorsNavTabId = (typeof CALCULATORS_NAV_ITEMS)[number]["id"];

export const CALCULATORS_NAV_TAB_IDS: readonly CalculatorsNavTabId[] =
  CALCULATORS_NAV_ITEMS.map((item) => item.id);

export function calculatorsNavTabIsActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
