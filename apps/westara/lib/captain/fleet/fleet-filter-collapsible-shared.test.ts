import { describe, expect, it } from "vitest";

import {
  buildFleetFilterSummaryParts,
  fleetAccountFilterUsesPopover,
  shouldRetainNeedsFeedFilter,
  showFleetNeedsFeedFilterChip,
  visibleFleetAccountFilterOptions,
} from "@/lib/captain/fleet/fleet-filter-collapsible-shared";

describe("buildFleetFilterSummaryParts", () => {
  it("builds summary from active filters", () => {
    expect(
      buildFleetFilterSummaryParts({
        filteredCount: 3,
        totalCount: 12,
        viewLabel: "Equities",
        accountLabel: "Brokerage",
        assetClassLabel: "US-listed",
        query: "AAPL",
      }),
    ).toEqual(["Equities", "Brokerage", "US-listed", "“AAPL”"]);
  });

  it("omits summary when no active filters", () => {
    expect(
      buildFleetFilterSummaryParts({
        filteredCount: 8,
        totalCount: 8,
      }),
    ).toEqual([]);
  });

  it("includes needs feed filter in summary", () => {
    expect(
      buildFleetFilterSummaryParts({
        filteredCount: 2,
        totalCount: 10,
        needsFeedOnly: true,
        needsFeedLabel: "Needs feed",
      }),
    ).toEqual(["Needs feed"]);
  });
});

describe("visibleFleetAccountFilterOptions", () => {
  const accounts = [
    { id: "a", count: 5 },
    { id: "b", count: 0 },
    { id: "c", count: 1 },
    { id: "d", count: 0 },
  ];

  it("drops empty accounts from the filter list", () => {
    expect(visibleFleetAccountFilterOptions(accounts, [])).toEqual([
      { id: "a", count: 5 },
      { id: "c", count: 1 },
    ]);
  });

  it("keeps a selected empty account so it can be cleared", () => {
    expect(visibleFleetAccountFilterOptions(accounts, ["d"])).toEqual([
      { id: "a", count: 5 },
      { id: "c", count: 1 },
      { id: "d", count: 0 },
    ]);
  });
});

describe("fleetAccountFilterUsesPopover", () => {
  it("keeps chips for a short list and a popover once names would wrap", () => {
    expect(fleetAccountFilterUsesPopover(6)).toBe(false);
    expect(fleetAccountFilterUsesPopover(7)).toBe(true);
  });
});

describe("needs-feed filter visibility", () => {
  it("keeps the chip while the filter is on even after count drops to 0", () => {
    expect(showFleetNeedsFeedFilterChip(true, 0)).toBe(true);
    expect(showFleetNeedsFeedFilterChip(false, 0)).toBe(false);
    expect(showFleetNeedsFeedFilterChip(false, 2)).toBe(true);
  });

  it("drops the filter once nothing still needs a feed", () => {
    expect(shouldRetainNeedsFeedFilter(true, 2)).toBe(true);
    expect(shouldRetainNeedsFeedFilter(true, 0)).toBe(false);
    expect(shouldRetainNeedsFeedFilter(false, 2)).toBe(false);
  });
});
