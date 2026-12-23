import { describe, expect, it } from "vitest";

import {
  bridgeBalancesAsOf,
  bridgeMissingBalances,
} from "@/lib/captain/bridge/bridge-missing-balance-shared";

const known = {
  id: "dkb",
  userId: "me",
  name: "DKB Girokonto",
  isActive: true,
  balanceMissing: null,
  balanceAsOf: "2026-12-21",
};
const missing = {
  ...known,
  id: "spk",
  name: "Sparkasse Girokonto",
  balanceMissing: { bookingCount: 43, lastBookingDate: "2026-12-18" },
  balanceAsOf: null,
};

describe("bridgeMissingBalances", () => {
  it("names the accounts and who may fill them in", () => {
    expect(
      bridgeMissingBalances(
        [known, missing, { ...missing, id: "partner", userId: "partner" }],
        "me",
      ),
    ).toEqual([
      {
        accountId: "spk",
        name: "Sparkasse Girokonto",
        bookingCount: 43,
        lastBookingDate: "2026-12-18",
        mine: true,
      },
      expect.objectContaining({ accountId: "partner", mine: false }),
    ]);
  });

  it("leaves out archived accounts", () => {
    expect(
      bridgeMissingBalances([{ ...missing, isActive: false }], "me"),
    ).toEqual([]);
  });
});

describe("bridgeBalancesAsOf", () => {
  it("uses the oldest balance", () => {
    expect(
      bridgeBalancesAsOf([
        known,
        { ...known, id: "ing", balanceAsOf: "2026-12-19" },
      ]),
    ).toEqual({ count: 2, asOfDate: "2026-12-19" });
  });

  it("says nothing once something without such a day counts too", () => {
    expect(
      bridgeBalancesAsOf([known, { ...known, id: "depot", balanceAsOf: null }]),
    ).toBeNull();
    expect(bridgeBalancesAsOf([])).toBeNull();
  });
});
