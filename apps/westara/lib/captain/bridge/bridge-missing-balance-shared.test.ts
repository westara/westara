import { describe, expect, it } from "vitest";

import {
  bridgeBalancesAsOf,
  bridgeDueBalances,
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

describe("bridgeDueBalances", () => {
  const typed = {
    ...known,
    balanceAsOf: "2026-11-25",
    cashOpeningAsOf: "2026-11-25",
    nativeCashBalance: 1250,
    nativeCurrency: "EUR",
    transactionCount: 1,
    isPortemonnaie: false,
  };
  const due = (patch: object = {}, today = "2026-12-25") =>
    bridgeDueBalances([{ ...typed, ...patch }], "me", today);

  it("asks after 30 days, not after 29", () => {
    expect(due()).toEqual([
      {
        accountId: "dkb",
        name: "DKB Girokonto",
        balanceEur: 1250,
        asOfDate: "2026-11-25",
      },
    ]);
    expect(due({}, "2026-12-24")).toEqual([]);
  });

  it("keeps zero and an overdraft", () => {
    expect(due({ nativeCashBalance: 0 })[0]?.balanceEur).toBe(0);
    expect(due({ nativeCashBalance: -80.25 })[0]?.balanceEur).toBe(-80.25);
  });

  it.each([
    ["transfers beside the balance", { transactionCount: 2 }],
    ["no typed balance", { cashOpeningAsOf: null }],
    ["a bank link or depot", { balanceAsOf: undefined }],
    [
      "an unknown balance",
      { balanceMissing: { bookingCount: 1, lastBookingDate: null } },
    ],
    ["another person's account", { userId: "partner" }],
    ["an account in dollars", { nativeCurrency: "USD" }],
    ["an archived account", { isActive: false }],
    ["the wallet", { isPortemonnaie: true }],
    ["cash on hand", { name: "Bargeld" }],
    ["a day in the future", { balanceAsOf: "2027-02-25" }],
  ])("never asks about %s", (_label, patch) => {
    expect(due(patch)).toEqual([]);
  });

  it("puts the oldest first", () => {
    expect(
      bridgeDueBalances(
        [typed, { ...typed, id: "old", balanceAsOf: "2026-10-01" }],
        "me",
        "2026-12-25",
      ).map((row) => row.accountId),
    ).toEqual(["old", "dkb"]);
  });
});
