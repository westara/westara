import { describe, expect, it } from "vitest";

import {
  buildFleetTableMetricFallbackChips,
  FLEET_FULL_COLUMN_SHEET_SURFACE,
  FLEET_SHEET_REQUIRED_FULL_COLUMNS,
} from "@/lib/captain/fleet/fleet-position-sheet-fields-shared";
import { FLEET_TABLE_COLUMN_ORDER } from "@/lib/captain/fleet/fleet-table-shared";

describe("FLEET_FULL_COLUMN_SHEET_SURFACE", () => {
  it("covers every full-table column", () => {
    for (const id of FLEET_TABLE_COLUMN_ORDER) {
      expect(FLEET_FULL_COLUMN_SHEET_SURFACE[id]).toBeDefined();
    }
  });

  it("has no required column still marked missing", () => {
    for (const id of FLEET_SHEET_REQUIRED_FULL_COLUMNS) {
      expect(FLEET_FULL_COLUMN_SHEET_SURFACE[id]).not.toBe("missing");
    }
  });

  it("maps weight and last activity into the snapshot", () => {
    expect(FLEET_FULL_COLUMN_SHEET_SURFACE.weightPct).toBe("snapshot");
    expect(FLEET_FULL_COLUMN_SHEET_SURFACE.lastPurchaseDate).toBe("snapshot");
  });
});

describe("buildFleetTableMetricFallbackChips", () => {
  it("formats EV and EBITDA when present", () => {
    const chips = buildFleetTableMetricFallbackChips({
      ev: 1_200_000_000,
      ebitda: 80_000_000,
      evLabel: "EV",
      ebitdaLabel: "EBITDA",
      formatLocale: "en-US",
    });
    expect(chips.map((c) => c.id)).toEqual(["ev", "ebitda"]);
    expect(chips[0]?.label).toBe("EV");
    expect(chips[0]?.value).toMatch(/€|EUR|1/);
  });

  it("skips null or zero metrics", () => {
    expect(
      buildFleetTableMetricFallbackChips({
        ev: null,
        ebitda: 0,
        evLabel: "EV",
        ebitdaLabel: "EBITDA",
      }),
    ).toEqual([]);
  });
});
