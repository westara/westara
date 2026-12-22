import { describe, expect, it } from "vitest";

import { pickTradingViewHoldingMatch } from "@/lib/captain/tradingview/tradingview-match-shared";

const SAP = { id: "h-sap", accountId: "a-1", symbol: "SAP.DE" };
const APPLE = { id: "h-aapl", accountId: "a-1", symbol: "AAPL" };
const APPLE_OTHER = { id: "h-aapl-2", accountId: "a-2", symbol: "AAPL" };

describe("pickTradingViewHoldingMatch", () => {
  it("links one exact symbol", () => {
    expect(pickTradingViewHoldingMatch("AAPL", [SAP, APPLE])).toEqual({
      holdingId: "h-aapl",
      accountId: "a-1",
    });
  });

  it("links a bare symbol to one suffixed holding", () => {
    expect(pickTradingViewHoldingMatch("SAP", [SAP, APPLE])).toEqual({
      holdingId: "h-sap",
      accountId: "a-1",
    });
  });

  it("leaves an ambiguous symbol unlinked", () => {
    expect(
      pickTradingViewHoldingMatch("AAPL", [APPLE, APPLE_OTHER]),
    ).toBeNull();
  });

  it("does not treat a different listing suffix as the same holding", () => {
    expect(
      pickTradingViewHoldingMatch("AAPL.US", [
        { id: "h-de", accountId: "a-1", symbol: "AAPL.DE" },
      ]),
    ).toBeNull();
    expect(
      pickTradingViewHoldingMatch("BRK.A", [
        { id: "h-b", accountId: "a-1", symbol: "BRK.B" },
      ]),
    ).toBeNull();
  });
});
