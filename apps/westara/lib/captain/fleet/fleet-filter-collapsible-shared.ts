import { FLEET_EQUITY_ASSET_CLASS_FILTER_OPTIONS } from "@/lib/captain/core/asset-class-shared";
import {
  shouldRetainAttentionFilter,
  showAttentionFilterControl,
} from "@/lib/captain/core/multi-filter-shared";

export const FLEET_ASSET_CLASS_OPTIONS =
  FLEET_EQUITY_ASSET_CLASS_FILTER_OPTIONS;

export type FleetAssetClassFilter =
  (typeof FLEET_ASSET_CLASS_OPTIONS)[number]["value"];

/** Wrap into a popover once chips would become a wall (Logbook pattern). */
export const FLEET_ACCOUNT_FILTER_CHIP_MAX = 6;

/** Empty accounts stay hidden unless they are part of the current selection. */
export function visibleFleetAccountFilterOptions<
  T extends { id: string; count: number },
>(accounts: readonly T[], selected: readonly string[]): T[] {
  if (selected.length === 0) {
    return accounts.filter((account) => account.count > 0);
  }
  const selectedIds = new Set(selected);
  return accounts.filter(
    (account) => account.count > 0 || selectedIds.has(account.id),
  );
}

export function fleetAccountFilterUsesPopover(visibleCount: number): boolean {
  return visibleCount > FLEET_ACCOUNT_FILTER_CHIP_MAX;
}

export type FleetFilterSummary = {
  filteredCount: number;
  totalCount: number;
  /** Non-default section view (equities / cash / btc). */
  viewLabel?: string;
  accountLabel?: string;
  assetClassLabel?: string;
  query?: string;
  needsFeedOnly?: boolean;
  needsFeedLabel?: string;
  preciousMetalOnly?: boolean;
  preciousMetalLabel?: string;
};

export function buildFleetFilterSummaryParts(
  summary: FleetFilterSummary,
): string[] {
  const parts: string[] = [];
  if (summary.viewLabel) parts.push(summary.viewLabel);
  if (summary.accountLabel) parts.push(summary.accountLabel);
  if (summary.assetClassLabel) {
    parts.push(summary.assetClassLabel);
  }
  if (summary.needsFeedOnly && summary.needsFeedLabel) {
    parts.push(summary.needsFeedLabel);
  }
  if (summary.preciousMetalOnly && summary.preciousMetalLabel) {
    parts.push(summary.preciousMetalLabel);
  }
  if (summary.query) parts.push(`“${summary.query}”`);
  return parts;
}

/**
 * Keep the needs-feed chip visible while the filter is on, even after the
 * last unresolved/stale listing is saved. Hiding the chip at count 0 while
 * `?needsFeed=1` stays on makes every equity disappear (Alle shows cash only).
 */
export function showFleetNeedsFeedFilterChip(
  needsFeedFilter: boolean,
  needsFeedCount: number,
): boolean {
  return showAttentionFilterControl(needsFeedFilter, needsFeedCount);
}

/**
 * Drop `needsFeed` once nothing still needs a feed — otherwise the filter
 * hides the entire stocks table after a successful Price listing save.
 */
export function shouldRetainNeedsFeedFilter(
  needsFeedFilter: boolean,
  needsFeedCount: number,
): boolean {
  return shouldRetainAttentionFilter(needsFeedFilter, needsFeedCount);
}

/** Same shape as the needs-feed chip: stay visible while the filter is on. */
export function showFleetPreciousMetalFilterChip(
  preciousMetalFilter: boolean,
  preciousMetalCount: number,
): boolean {
  return showAttentionFilterControl(preciousMetalFilter, preciousMetalCount);
}

/** Drop `metal` once the equities book has no quoted certificate. */
export function shouldRetainPreciousMetalFilter(
  preciousMetalFilter: boolean,
  preciousMetalCount: number,
): boolean {
  return shouldRetainAttentionFilter(preciousMetalFilter, preciousMetalCount);
}
