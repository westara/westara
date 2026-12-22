import { describe, expect, it } from "vitest";

import {
  askWestaraGoesInPhoneOverflow,
  CAPTAIN_BAR_PHONE_GAP_PX,
  CAPTAIN_BAR_PHONE_OVERLAP_PX,
  CAPTAIN_BAR_PHONE_RAIL_PX,
  captainBarOverflowItems,
  captainBarPhoneClusterWidth,
  refreshGoesInPhoneOverflow,
} from "@/lib/captain/nav/captain-bar-overflow-shared";

describe("captainBarOverflowItems", () => {
  it("offers Ask Westara, then refresh, search, and needs-feed", () => {
    expect(
      captainBarOverflowItems({
        refresh: true,
        search: true,
        needsFeed: true,
        askWestara: true,
      }),
    ).toEqual(["askWestara", "refresh", "search", "needsFeed"]);
  });

  it("drops items that do not apply", () => {
    expect(
      captainBarOverflowItems({
        refresh: false,
        search: true,
        needsFeed: false,
        askWestara: false,
      }),
    ).toEqual(["search"]);
    expect(
      captainBarOverflowItems({
        refresh: false,
        search: false,
        needsFeed: false,
        askWestara: false,
      }),
    ).toEqual([]);
  });
});

describe("captainBarPhoneClusterWidth", () => {
  it("fits more, setup, and the avatar beside the centered mark", () => {
    expect(CAPTAIN_BAR_PHONE_OVERLAP_PX).toBe(0);
    expect(CAPTAIN_BAR_PHONE_GAP_PX).toBe(8);
    expect(CAPTAIN_BAR_PHONE_RAIL_PX).toBe(148);
    const preferred = captainBarPhoneClusterWidth({
      more: true,
      gettingStarted: true,
      avatar: true,
      overlapPx: CAPTAIN_BAR_PHONE_OVERLAP_PX,
    });
    expect(preferred).toBe(148);
    expect(preferred).toBeLessThanOrEqual(CAPTAIN_BAR_PHONE_RAIL_PX);
  });

  it("moves refresh into the phone overflow so the mark stays visible", () => {
    expect(refreshGoesInPhoneOverflow()).toBe(true);
    const withRefresh = captainBarPhoneClusterWidth({
      refresh: true,
      more: true,
      gettingStarted: true,
      avatar: true,
    });
    expect(withRefresh).toBe(200);
    expect(withRefresh).toBeGreaterThan(CAPTAIN_BAR_PHONE_RAIL_PX);
  });

  it("moves Ask Westara into the phone overflow", () => {
    expect(askWestaraGoesInPhoneOverflow()).toBe(true);
    const withAsk = captainBarPhoneClusterWidth({
      more: true,
      gettingStarted: true,
      avatar: true,
      askWestara: true,
    });
    expect(withAsk).toBe(192);
    expect(withAsk).toBeGreaterThan(CAPTAIN_BAR_PHONE_RAIL_PX);
  });
});
