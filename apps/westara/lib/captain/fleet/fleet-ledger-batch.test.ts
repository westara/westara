import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

describe("fleet All holdings batch", () => {
  it("loads holdings with one IN query and does not loop loadFleetRowsFromDb", () => {
    const fleet = readFileSync(
      path.join(process.cwd(), "lib/captain/fleet/index.ts"),
      "utf8",
    );
    expect(fleet).toContain("loadFleetRowsFromDbForUserIds");
    expect(fleet).toContain("ledgerUserIdPredicate(holdings.userId, userIds)");
    expect(fleet).toContain("eq(momentumSignals.userId, holdings.userId)");
    expect(fleet).toContain("getFleetRowsForLedger");
    expect(fleet).not.toMatch(
      /for \(const uid of scope\.filterUserIds\)[\s\S]*loadFleetRowsFromDb\(db, uid\)/,
    );
    expect(fleet).not.toContain("withHouseholdMemberDb");
  });

  it("reads day change from the listing, not a stale book symbol", () => {
    const fleet = readFileSync(
      path.join(process.cwd(), "lib/captain/fleet/index.ts"),
      "utf8",
    );
    expect(fleet).toContain("buildFleetDayChangeBySymbol(priceChangeRows)");
    expect(fleet).toContain("fleetHoldingDayChangePct(");
    expect(fleet).not.toContain("resolvePriceFeedMapValue(");
  });
});
