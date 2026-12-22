import { describe, expect, it } from "vitest";

import type { FleetAccount } from "@/lib/captain/fleet/fleet-shared";
import { resolveQuickLogDefaults } from "@/lib/captain/logbook/quick-log-shared";

const accounts: FleetAccount[] = [
  {
    id: "cash-1",
    name: "VR Cash",
    color: null,
    accountType: "bank_cash",
    ownerLabel: "Max",
  },
  {
    id: "btc-1",
    name: "JADE Black",
    color: null,
    accountType: "btc_wallet",
    ownerLabel: null,
  },
  {
    id: "depot-1",
    name: "Max VR-Bank",
    color: null,
    accountType: "bank_portfolio",
    ownerLabel: "Max",
  },
];

describe("resolveQuickLogDefaults", () => {
  it("uses cash defaults on accounts page", () => {
    const defaults = resolveQuickLogDefaults({
      pathname: "/accounts",
      searchParams: new URLSearchParams(),
      accounts,
    });
    expect(defaults.accountId).toBe("cash-1");
    expect(defaults.transactionType).toBe("transfer_in");
  });

  it("uses BTC defaults for fleet BTC highlight", () => {
    const defaults = resolveQuickLogDefaults({
      pathname: "/fleet",
      searchParams: new URLSearchParams({
        highlight: "BTC",
        accountId: "btc-1",
      }),
      accounts,
    });
    expect(defaults.accountId).toBe("btc-1");
    expect(defaults.symbol).toBe("BTC");
  });

  it("skips an end-value depot when choosing a trade account", () => {
    const defaults = resolveQuickLogDefaults({
      pathname: "/fleet",
      searchParams: new URLSearchParams(),
      accounts: [
        {
          id: "end",
          name: "UnionDepot",
          color: null,
          accountType: "bank_portfolio",
          ownerLabel: null,
          statementBook: true,
        },
        ...accounts,
      ],
    });
    expect(defaults.accountId).toBe("depot-1");
  });

  it("uses equity defaults for fleet stock highlight", () => {
    const defaults = resolveQuickLogDefaults({
      pathname: "/fleet",
      searchParams: new URLSearchParams({
        highlight: "MSTR",
        accountId: "depot-1",
      }),
      accounts,
    });
    expect(defaults.symbol).toBe("MSTR");
    expect(defaults.transactionType).toBe("buy");
  });

  it("does not pin a loan-only household to a logbook buy", () => {
    const loanOnly: FleetAccount[] = [
      {
        id: "loan-1",
        name: "Membership",
        color: null,
        accountType: "other",
        ownerLabel: null,
      },
    ];
    const defaults = resolveQuickLogDefaults({
      pathname: "/log",
      searchParams: new URLSearchParams({ accountId: "loan-1" }),
      accounts: loanOnly,
    });
    expect(defaults.accountId).toBeUndefined();
    expect(defaults.symbol).toBeUndefined();
  });
});
