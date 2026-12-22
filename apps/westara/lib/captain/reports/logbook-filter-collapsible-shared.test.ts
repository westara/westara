import { describe, expect, it } from "vitest";

import {
  buildLogbookFilterSummaryParts,
  hasLogbookScopeFilters,
} from "@/components/captain/logbook-filter-collapsible";

describe("buildLogbookFilterSummaryParts", () => {
  it("builds scope summary from active filters", () => {
    expect(
      buildLogbookFilterSummaryParts({
        totalCount: 847,
        accountLabel: "Brokerage",
        yearLabel: "2024",
        typeLabel: "Buy",
        query: "AAPL",
      }),
    ).toEqual(["Brokerage", "2024", "Buy", "“AAPL”"]);
  });

  it("omits unset scope labels", () => {
    expect(
      buildLogbookFilterSummaryParts({
        totalCount: 12,
        yearLabel: undefined,
        typeLabel: undefined,
      }),
    ).toEqual([]);
  });

  it("detects scoped filters", () => {
    expect(
      hasLogbookScopeFilters({
        totalCount: 12,
        typeLabel: undefined,
      }),
    ).toBe(false);
    expect(
      hasLogbookScopeFilters({
        totalCount: 3,
        query: "btc",
      }),
    ).toBe(true);
  });
});
