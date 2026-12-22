import { describe, expect, it } from "vitest";

import {
  accountPositionsColumnKind,
  accountPositionsSortValue,
  isMaterialBtcQuantity,
  resolveAccountPositionsColumn,
} from "@/lib/captain/accounts/accounts-positions-column-shared";

describe("accountPositionsColumnKind", () => {
  it("dashes cash, BTC qty for wallets/exchanges, count for depots", () => {
    expect(accountPositionsColumnKind("bank_cash")).toBe("dash");
    expect(accountPositionsColumnKind("btc_wallet")).toBe("btc_quantity");
    expect(accountPositionsColumnKind("btc_exchange")).toBe("btc_quantity");
    expect(accountPositionsColumnKind("bank_portfolio")).toBe(
      "instrument_count",
    );
    expect(accountPositionsColumnKind("loan")).toBe("dash");
    expect(accountPositionsColumnKind("membership")).toBe("instrument_count");
    expect(accountPositionsColumnKind("other")).toBe("dash");
    expect(accountPositionsColumnKind("home")).toBe("dash");
    expect(accountPositionsColumnKind("property")).toBe("dash");
    expect(accountPositionsColumnKind("vehicle")).toBe("dash");
    expect(accountPositionsColumnKind("valuable")).toBe("dash");
  });
});

describe("resolveAccountPositionsColumn", () => {
  it("returns em dash for cash", () => {
    expect(
      resolveAccountPositionsColumn({
        accountType: "bank_cash",
        positionCount: 1,
        btcQuantity: 0,
      }),
    ).toEqual({ kind: "dash", text: "—" });
  });

  it("returns BTC amount when material", () => {
    expect(
      resolveAccountPositionsColumn({
        accountType: "btc_wallet",
        positionCount: 1,
        btcQuantity: 0.42,
      }),
    ).toEqual({ kind: "btc_quantity", text: null, value: 0.42 });
  });

  it("dashes empty BTC wallets instead of 0", () => {
    expect(
      resolveAccountPositionsColumn({
        accountType: "btc_wallet",
        positionCount: 0,
        btcQuantity: 0,
      }).kind,
    ).toBe("dash");
  });

  it("returns instrument count for depots", () => {
    expect(
      resolveAccountPositionsColumn({
        accountType: "bank_portfolio",
        positionCount: 12,
      }),
    ).toEqual({ kind: "instrument_count", text: "12", value: 12 });
  });
});

describe("isMaterialBtcQuantity", () => {
  it("rejects null, zero, and non-finite", () => {
    expect(isMaterialBtcQuantity(null)).toBe(false);
    expect(isMaterialBtcQuantity(0)).toBe(false);
    expect(isMaterialBtcQuantity(Number.NaN)).toBe(false);
    expect(isMaterialBtcQuantity(1e-8)).toBe(true);
  });
});

describe("accountPositionsSortValue", () => {
  it("sorts BTC by quantity and depot by instrument count", () => {
    expect(
      accountPositionsSortValue({
        accountType: "btc_wallet",
        positionCount: 1,
        btcQuantity: 2.5,
      }),
    ).toBe(2.5);
    expect(
      accountPositionsSortValue({
        accountType: "bank_portfolio",
        positionCount: 7,
      }),
    ).toBe(7);
    expect(
      accountPositionsSortValue({
        accountType: "bank_cash",
        positionCount: 1,
      }),
    ).toBe(0);
  });
});
