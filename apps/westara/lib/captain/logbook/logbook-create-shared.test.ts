import { describe, expect, it } from "vitest";

import {
  buildLogbookCreateHref,
  formatLogbookCreateAmountInput,
  parseLogbookCreateDraftFromSearchParams,
  pickPrimaryCashAccountForLogbook,
  resolveCashLogbookCreateDraft,
  stripLogbookCreateConsumedParams,
} from "@/lib/captain/logbook/logbook-create-shared";

describe("logbook-create-shared", () => {
  it("builds create href with account, type, amount, and notes", () => {
    expect(
      buildLogbookCreateHref({
        accountId: "acct-1",
        transactionType: "transfer_in",
        amountEur: "1500",
        notes: "From Bridge",
      }),
    ).toBe(
      "/log?create=1&type=transfer_in&accountId=acct-1&amount=1500&notes=From+Bridge",
    );
  });

  it("parses create draft from search params", () => {
    expect(
      parseLogbookCreateDraftFromSearchParams({
        accountId: "acct-1",
        type: "transfer_in",
        amount: "2500.5",
        notes: "Suggested deposit",
      }),
    ).toEqual({
      accountId: "acct-1",
      transactionType: "transfer_in",
      quantity: "2500,5",
      amountEur: "2500,5",
      notes: "Suggested deposit",
    });
  });

  it("formats calm whole-euro suggestions for German inputs", () => {
    expect(formatLogbookCreateAmountInput(1234.56)).toBe("1234,56");
    expect(formatLogbookCreateAmountInput(800)).toBe("800");
  });

  it("picks the cash account with the most logbook activity", () => {
    expect(
      pickPrimaryCashAccountForLogbook(
        [
          { id: "cash-b", accountType: "bank_cash" },
          { id: "cash-a", accountType: "bank_cash" },
          { id: "broker", accountType: "broker" },
        ],
        { "cash-a": 2, "cash-b": 5, broker: 99 },
      ),
    ).toEqual({ accountId: "cash-b", transactionCount: 5 });
  });

  it("resolves cash transfer_in when the account already has entries", () => {
    expect(
      resolveCashLogbookCreateDraft({
        accountId: "cash-1",
        transactionCount: 3,
        suggestedAmount: 750,
        notes: "From Bridge",
      }),
    ).toEqual({
      accountId: "cash-1",
      transactionType: "transfer_in",
      symbol: "EUR",
      quantity: "750",
      amountEur: "750",
      notes: "From Bridge",
    });
  });

  it("uses multi-fiat cash native currency as symbol", () => {
    expect(
      resolveCashLogbookCreateDraft({
        accountId: "cash-usd",
        transactionCount: 0,
        nativeCurrency: "usd",
      }),
    ).toMatchObject({
      accountId: "cash-usd",
      transactionType: "opening_balance",
      symbol: "USD",
    });
  });

  it("strips consumed create params from the URL", () => {
    const params = new URLSearchParams(
      "create=1&type=transfer_in&amount=500&notes=Hi&symbol=EUR&accountId=acct-1&query=AAPL",
    );
    stripLogbookCreateConsumedParams(params);
    expect(params.toString()).toBe("accountId=acct-1&query=AAPL");
  });
});
