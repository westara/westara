import { describe, expect, it } from "vitest";

import {
  contractExcludesPriceHighlight,
  contractLastDebitIso,
  contractShowsPriceIncreaseBadge,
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

describe("contractShowsPriceIncreaseBadge", () => {
  const base = {
    status: "active" as const,
    cadence: "monthly",
    category: "Subscriptions",
    kind: "streaming" as const,
    monthlyEquivalent: null,
  };

  it("flags a sustained higher price step on streaming", () => {
    expect(
      contractShowsPriceIncreaseBadge({
        ...base,
        lastAmount: 9.99,
        evidenceBookings: [
          { id: "a", date: "2026-07-01", amount: -9.99 },
          { id: "b", date: "2026-08-01", amount: -9.99 },
          { id: "c", date: "2026-09-01", amount: -12.99 },
          { id: "d", date: "2026-10-01", amount: -12.99 },
        ],
      }),
    ).toBe(true);
  });

  it("does not flag insurance even with a price step pattern", () => {
    expect(
      contractShowsPriceIncreaseBadge({
        ...base,
        category: "Insurance",
        kind: "insurance",
        lastAmount: 40,
        evidenceBookings: [
          { id: "a", date: "2026-07-01", amount: -40 },
          { id: "b", date: "2026-08-01", amount: -40 },
          { id: "c", date: "2026-09-01", amount: -55 },
          { id: "d", date: "2026-10-01", amount: -55 },
        ],
      }),
    ).toBe(false);
  });
});
