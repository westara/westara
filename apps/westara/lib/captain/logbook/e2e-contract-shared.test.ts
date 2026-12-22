import { describe, expect, it } from "vitest";

import { logbookFormTitleForAccountType } from "@/lib/captain/accounts/logbook-defaults-shared";

import {
  LOGBOOK_CREATE_TITLE_PATTERN,
  LOGBOOK_E2E,
  logbookCreateTitleForAccountType,
} from "@/lib/captain/logbook/e2e-contract-shared";

describe("logbook E2E contract", () => {
  it("keeps identity field testids stable", () => {
    expect(LOGBOOK_E2E).toMatchObject({
      tradeSheet: "logbook-trade-sheet",
      symbolInput: "logbook-symbol-input",
      wknInput: "logbook-wkn-input",
      isinInput: "logbook-isin-input",
      knownInstrumentStrip: "logbook-known-instrument-strip",
      missingInstrumentStrip: "logbook-missing-instrument-strip",
    });
  });

  it("maps brokerage accounts to Log a trade", () => {
    expect(logbookCreateTitleForAccountType("bank_portfolio")).toBe(
      "Log a trade",
    );
    expect(LOGBOOK_CREATE_TITLE_PATTERN.test("Log a trade")).toBe(true);
  });

  it("names a cash edit a booking and a trade edit a transaction", () => {
    expect(logbookFormTitleForAccountType("bank_cash", false)).toBe(
      "Edit booking",
    );
    expect(logbookFormTitleForAccountType("btc_wallet", false)).toBe(
      "Edit Bitcoin BTC entry",
    );
    expect(logbookFormTitleForAccountType("bank_portfolio", false)).toBe(
      "Edit transaction",
    );
    expect(logbookFormTitleForAccountType("btc_exchange", false, "buy")).toBe(
      "Edit transaction",
    );
  });

  it("maps a membership share to Record a share", () => {
    expect(logbookCreateTitleForAccountType("membership")).toBe(
      "Record a share",
    );
    expect(logbookFormTitleForAccountType("membership", false)).toBe(
      "Edit share",
    );
    expect(LOGBOOK_CREATE_TITLE_PATTERN.test("Record a share")).toBe(true);
  });

  it("maps cash accounts to Record cash movement", () => {
    expect(logbookCreateTitleForAccountType("bank_cash")).toBe(
      "Record cash movement",
    );
    expect(LOGBOOK_CREATE_TITLE_PATTERN.test("Record cash movement")).toBe(
      true,
    );
  });

  it("maps BTC wallets to Record Bitcoin BTC balance", () => {
    expect(logbookCreateTitleForAccountType("btc_wallet")).toBe(
      "Record Bitcoin BTC balance",
    );
    expect(
      LOGBOOK_CREATE_TITLE_PATTERN.test("Record Bitcoin BTC balance"),
    ).toBe(true);
    expect(
      LOGBOOK_CREATE_TITLE_PATTERN.test("Record Bitcoin XBT balance"),
    ).toBe(true);
  });

  it("maps BTC exchanges to Log BTC transaction", () => {
    expect(logbookCreateTitleForAccountType("btc_exchange")).toBe(
      "Log BTC transaction",
    );
    expect(LOGBOOK_CREATE_TITLE_PATTERN.test("Log BTC transaction")).toBe(true);
  });

  it("maps BTC exchange opening balance to Set BTC opening balance", () => {
    expect(
      logbookFormTitleForAccountType("btc_exchange", true, "opening_balance"),
    ).toBe("Set BTC opening balance");
    expect(LOGBOOK_CREATE_TITLE_PATTERN.test("Set BTC opening balance")).toBe(
      true,
    );
  });
});
