import { describe, expect, it } from "vitest";
import { buildFleetTableColumns } from "@/components/captain/fleet/fleet-table-columns";
import type { FleetCopy } from "@/hooks/use-fleet-copy";
import { FLEET_TABLE_COLUMN_ORDER } from "@/lib/captain/fleet/fleet-table-shared";

const fleetCopy = {
  columnLabel: (columnId: string) => columnId,
  assetClassFilterLabel: (value: string) => value,
  columnHints: { unrealizedPnlAria: "Unrealized P&L" },
} as unknown as FleetCopy;

describe("buildFleetTableColumns", () => {
  it("defines every canonical holdings column", () => {
    const columns = buildFleetTableColumns({
      fleetCopy,
      formatLocale: "en-DE",
      fxStale: false,
      maxUnrealizedPnlAbs: 1,
      isFocus: false,
      foldIdentity: false,
      pnlBarsEnabled: false,
      portfolioBase: "EUR",
    });
    const ids = columns.map((column) => column.id);
    expect(ids).toEqual(expect.arrayContaining([...FLEET_TABLE_COLUMN_ORDER]));
  });
});
