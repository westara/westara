/**
 * One visibility pass for desktop sidebar groups and the mobile "more" sheet.
 * Empty groups are dropped once, after every filter, so a heading never
 * survives with zero items and a dropped group cannot leave a second divider.
 */

import {
  type CaptainFocus,
  filterCaptainMobileMoreGroups,
  filterCaptainNavGroups,
} from "@/lib/captain/core/captain-focus-shared";
import { filterContractsNavGroups } from "@/lib/captain/core/contracts-preference-shared";
import { filterIlliquidNavGroups } from "@/lib/captain/core/illiquid-preference-shared";
import type { CaptainNavGroup } from "@/lib/captain/nav/captain-nav";
import { filterRadarNavGroups } from "@/lib/captain/radar/radar-preview-access-shared";
import { filterReportsNavGroups } from "@/lib/captain/reports/reports-access-shared";

export const PORTEMONNAIE_NAV_HREF = "/cash";

export type CaptainNavVisibility = {
  focus: CaptainFocus;
  showRadar: boolean;
  illiquidEnabled: boolean;
  contractsEnabled: boolean;
  reportsAllowed: boolean;
  /** Sidebar row. Off until this member has a flagged Portemonnaie. */
  portemonnaieEnabled: boolean;
};

export function filterPortemonnaieNavGroups<
  T extends { items: { href: string }[] },
>(groups: T[], enabled: boolean): T[] {
  if (enabled) return groups;
  return groups.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.href !== PORTEMONNAIE_NAV_HREF),
  }));
}

export function omitEmptyCaptainNavGroups<
  T extends { items: readonly unknown[] },
>(groups: T[]): T[] {
  return groups.filter((group) => group.items.length > 0);
}

function applyCaptainNavModuleFilters(
  groups: CaptainNavGroup[],
  visibility: CaptainNavVisibility,
): CaptainNavGroup[] {
  return filterReportsNavGroups(
    filterPortemonnaieNavGroups(
      filterContractsNavGroups(
        filterIlliquidNavGroups(
          filterRadarNavGroups(groups, visibility.showRadar),
          visibility.illiquidEnabled,
        ),
        visibility.contractsEnabled,
      ),
      visibility.portemonnaieEnabled,
    ),
    visibility.reportsAllowed,
  );
}

export function resolveCaptainSidebarNavGroups(
  groups: CaptainNavGroup[],
  visibility: CaptainNavVisibility,
): CaptainNavGroup[] {
  return omitEmptyCaptainNavGroups(
    applyCaptainNavModuleFilters(
      filterCaptainNavGroups(groups, visibility.focus),
      visibility,
    ),
  );
}

export function resolveCaptainMobileMoreNavGroups(
  groups: CaptainNavGroup[],
  visibility: CaptainNavVisibility,
): CaptainNavGroup[] {
  return omitEmptyCaptainNavGroups(
    applyCaptainNavModuleFilters(
      filterCaptainMobileMoreGroups(groups, visibility.focus),
      visibility,
    ),
  );
}
