import { describe, expect, it } from "vitest";

import {
  contractExcludesPriceHighlight,
  contractLastDebitIso,
} from "@/lib/captain/contracts/contracts-row-flags-shared";

describe("contractLastDebitIso", () => {
  it("returns the newest evidence booking day", () => {
    expect(
      contractLastDebitIso({
        evidenceBookings: [
          { date: "2026-09-01", amount: -10 },
          { date: "2026-10-08", amount: -12 },
        ],
      }),
    ).toBe("2026-10-08");
  });
});

describe("contractExcludesPriceHighlight", () => {
  it("excludes insurance, loan, and pension-like categories", () => {
    expect(
      contractExcludesPriceHighlight({
        category: "Insurance",
        kind: null,
      }),
    ).toBe(true);
    expect(
      contractExcludesPriceHighlight({
        category: "Debt Repayment",
        kind: "loan",
      }),
    ).toBe(true);
    expect(
      contractExcludesPriceHighlight({
        category: "Betriebliche Altersvorsorge",
        kind: "other",
      }),
    ).toBe(true);
    expect(
      contractExcludesPriceHighlight({
        category: "Streaming",
        kind: "streaming",
      }),
    ).toBe(false);
  });
});
