import { describe, expect, it } from "vitest";

import {
  intelligenceLegacyTabToRadar,
  parseRadarTab,
  radarTabIndex,
} from "@/lib/captain/radar/radar-tab-shared";

describe("parseRadarTab", () => {
  it("parses war-room tab", () => {
    expect(parseRadarTab("war-room")).toBe("war-room");
  });

  it("falls back for unknown", () => {
    expect(parseRadarTab("nope", "watchlist")).toBe("watchlist");
  });
});

describe("intelligenceLegacyTabToRadar", () => {
  it("maps stock to war-room", () => {
    expect(intelligenceLegacyTabToRadar("stock")).toBe("war-room");
  });
});

describe("radarTabIndex", () => {
  it("maps tabs to underline columns", () => {
    expect(radarTabIndex("scan")).toBe(0);
    expect(radarTabIndex("watchlist")).toBe(1);
    expect(radarTabIndex("war-room")).toBe(2);
  });
});
