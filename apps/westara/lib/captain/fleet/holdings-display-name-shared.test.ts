import { describe, expect, it } from "vitest";

import { resolveRebuiltHoldingName } from "@/lib/captain/fleet/holdings-display-name-shared";

describe("resolveRebuiltHoldingName", () => {
  it("keeps an existing nickname over the latest logbook legal name", () => {
    expect(
      resolveRebuiltHoldingName({
        existingName: "Booking",
        latestTransactionName: "BOOKING HOLDINGS INC. REGISTERED SHARES",
        instrumentName: "Booking Holdings Inc",
      }),
    ).toBe("Booking");
  });

  it("uses the latest transaction name when the holding has no label yet", () => {
    expect(
      resolveRebuiltHoldingName({
        existingName: null,
        latestTransactionName: "BOOKING HOLDINGS INC. REGISTERED SHARES",
        instrumentName: "Booking Holdings Inc",
      }),
    ).toBe("BOOKING HOLDINGS INC. REGISTERED SHARES");
  });

  it("honors an explicit metadata clear", () => {
    expect(
      resolveRebuiltHoldingName({
        metadataNameProvided: true,
        metadataName: "  ",
        existingName: "Booking",
        latestTransactionName: "BOOKING HOLDINGS INC.",
      }),
    ).toBeNull();
  });
});
