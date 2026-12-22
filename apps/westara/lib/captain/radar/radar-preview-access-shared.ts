/**
 * Radar is coming soon for general captains. Preview access is ops staff only
 * (`isStaffUser` / `staff_roles` + legacy `ADMIN_USER_IDS`). The boolean is
 * resolved on the server and passed into shell chrome; this module stays pure
 * and client-safe for nav filtering only.
 */

import type {
  CaptainNavGroup,
  CaptainNavItem,
} from "@/lib/captain/nav/captain-nav";

/** Radar destinations (nav, shortcuts, deep links). */
export const RADAR_ROUTE_PATH = "/radar";

export function isRadarNavHref(href: string): boolean {
  const path = href.split("?")[0] ?? href;
  return path === RADAR_ROUTE_PATH || path.startsWith(`${RADAR_ROUTE_PATH}/`);
}

/** Strip Radar items when the captain is not ops staff. */
export function filterRadarNavGroups(
  groups: CaptainNavGroup[],
  showRadar: boolean,
): CaptainNavGroup[] {
  if (showRadar) return groups;
  return groups
    .map((group) => {
      const items = group.items.filter((item) => !isRadarNavHref(item.href));
      if (items.length === 0) return null;
      return { ...group, items };
    })
    .filter((group): group is CaptainNavGroup => group != null);
}

export function filterRadarNavItems(
  items: CaptainNavItem[],
  showRadar: boolean,
): CaptainNavItem[] {
  if (showRadar) return items;
  return items.filter((item) => !isRadarNavHref(item.href));
}
