import { describe, expect, it } from "vitest";

import {
  activitySymbolsThatCanOpenHoldings,
  brokerRowsThatCanOpenHoldings,
  importSymbolsThatCanOpenHoldings,
} from "@/lib/captain/import/import-symbol-quota-shared";

describe("importSymbolsThatCanOpenHoldings", () => {
  it("counts holdings and opening trades, not sells or dividends", () => {
    expect(
      importSymbolsThatCanOpenHoldings({
        importHoldings: true,
        importTransactions: true,
        holdings: [{ symbol: "sap" }],
        transactions: [
          { symbol: "aapl", transactionType: "buy" },
          { symbol: "msft", transactionType: "sell" },
          { symbol: "sie", transactionType: "dividend" },
          { symbol: "btc", transactionType: "transfer_in" },
          { symbol: "eth", transactionType: "opening_balance" },
        ],
      }),
    ).toEqual(["sap", "aapl", "btc", "eth"]);
  });

  it("ignores a sheet the captain did not select", () => {
    expect(
      importSymbolsThatCanOpenHoldings({
        importHoldings: false,
        importTransactions: false,
        holdings: [{ symbol: "SAP" }],
        transactions: [{ symbol: "AAPL", transactionType: "buy" }],
      }),
    ).toEqual([]);
  });
});

describe("activitySymbolsThatCanOpenHoldings", () => {
  it("does not charge a symbol that nets to flat", () => {
    expect(
      activitySymbolsThatCanOpenHoldings([
        { symbol: "AAPL", transactionType: "buy", quantity: 2 },
        { symbol: "AAPL", transactionType: "sell", quantity: 2 },
      ]),
    ).toEqual([]);
  });

  it("charges a still-open buy and ignores dividends and cash", () => {
    expect(
      activitySymbolsThatCanOpenHoldings([
        { symbol: "aapl", transactionType: "buy", quantity: 1 },
        { symbol: "MSFT", transactionType: "dividend", quantity: 1 },
        { symbol: "EUR", transactionType: "opening_balance", quantity: 100 },
        { symbol: "CASH", transactionType: "opening_balance", quantity: 50 },
      ]),
    ).toEqual(["AAPL"]);
  });

  it("does not let two accounts cancel the same new ticker", () => {
    expect(
      activitySymbolsThatCanOpenHoldings([
        {
          symbol: "SAP",
          transactionType: "buy",
          quantity: 1,
          accountKey: "broker-a",
        },
        {
          symbol: "SAP",
          transactionType: "sell",
          quantity: 1,
          accountKey: "broker-b",
        },
      ]),
    ).toEqual(["SAP"]);
  });
});

describe("brokerRowsThatCanOpenHoldings", () => {
  it("maps broker Buy and Sell labels before netting", () => {
    expect(
      brokerRowsThatCanOpenHoldings([
        { Symbol: "AAPL", Type: "Buy", Qty: 3 },
        { Symbol: "AAPL", Type: "Sell", Qty: 3 },
        { Symbol: "SAP", Type: "Buy", Qty: "1" },
      ]),
    ).toEqual(["SAP"]);
  });
});
