import { describe, expect, it } from "vitest";

import { roicIdentifierCandidates } from "@/lib/captain/fundamentals/fundamentals-shared";

describe("roicIdentifierCandidates", () => {
  it("expands bare US symbols", () => {
    expect(roicIdentifierCandidates("aapl")).toEqual([
      "NASDAQ:AAPL",
      "NYSE:AAPL",
      "AMEX:AAPL",
      "AAPL",
    ]);
  });

  it("maps Yahoo EU suffixes", () => {
    expect(roicIdentifierCandidates("SAP.DE")[0]).toBe("XETR:SAP");
  });

  it("keeps exchange-qualified symbols", () => {
    expect(roicIdentifierCandidates("NASDAQ:MSFT")).toEqual(["NASDAQ:MSFT"]);
  });
});
