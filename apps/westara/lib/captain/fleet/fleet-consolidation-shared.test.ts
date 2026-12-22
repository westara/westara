import { describe, expect, it } from "vitest";

import {
  buildFleetConsolidationHint,
  displayFleetHoldingNotes,
  fleetConsolidationShortLabel,
  fleetConsolidationTooltip,
  mergeConsolidationMarker,
  openingBalanceHashAccountId,
  parseConsolidatedAccountIds,
  stripConsolidationMarker,
} from "@/lib/captain/fleet/fleet-consolidation-shared";

describe("fleet-consolidation-shared", () => {
  it("round-trips consolidation markers in holding notes", () => {
    const merged = mergeConsolidationMarker("User note", [
      "depot-b",
      "depot-c",
      "depot-b",
    ]);
    expect(merged).toContain("User note");
    expect(parseConsolidatedAccountIds(merged)).toEqual(["depot-b", "depot-c"]);
    expect(stripConsolidationMarker(merged)).toBe("User note");
    expect(displayFleetHoldingNotes(merged)).toBe("User note");
    expect(
      displayFleetHoldingNotes("<!--captain:consolidated:depot-b-->"),
    ).toBeNull();
  });

  it("parses opening-balance import hashes", () => {
    expect(openingBalanceHashAccountId("ob:depot-a:MSTR", "MSTR")).toBe(
      "depot-a",
    );
    expect(openingBalanceHashAccountId("ob:depot-a:MSFT", "MSTR")).toBeNull();
  });

  it("builds tooltip and short labels", () => {
    const hint = buildFleetConsolidationHint({
      fromAccountIds: ["depot-b"],
      accountNameById: new Map([["depot-b", "Volksbank Depot"]]),
    });
    if (!hint) throw new Error("expected consolidation hint");
    expect(fleetConsolidationShortLabel(hint)).toBe("+1 depot");
    expect(fleetConsolidationTooltip(hint)).toContain("Volksbank Depot");
  });
});
