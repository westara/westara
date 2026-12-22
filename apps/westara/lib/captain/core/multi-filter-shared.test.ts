import { describe, expect, it } from "vitest";

import {
  buildLogbookInitialFilterUrlPatch,
  clearFleetScopeUrlParams,
  clearLogbookScopeUrlParams,
  encodeCommaSeparated,
  formatAccountSelectionLabel,
  formatYearRangeLabel,
  hasLogbookAccountsInUrl,
  isMultiFilterOptionChecked,
  parseCommaSeparatedValues,
  parseLogbookAccountIdsFromParams,
  parseLogbookYearsFromParams,
  shouldRetainAttentionFilter,
  shouldShowFilteredSection,
  showAttentionFilterControl,
  toggleMultiFilterValue,
} from "@/lib/captain/core/multi-filter-shared";
import { parseLogbookYearFilter } from "@/lib/captain/reports/logbook-shared";

describe("multi-filter-shared", () => {
  it("parses and encodes comma-separated values", () => {
    expect(parseCommaSeparatedValues("a, b,,c")).toEqual(["a", "b", "c"]);
    expect(encodeCommaSeparated(["a", "b"])).toBe("a,b");
    expect(encodeCommaSeparated([])).toBeUndefined();
  });

  it("parses account ids with legacy single param fallback", () => {
    const acct1 = "00000000-0000-4000-8000-000000000001";
    const acct2 = "00000000-0000-4000-8000-000000000002";
    const valid = new Set([acct1, acct2]);
    expect(
      parseLogbookAccountIdsFromParams(
        { accounts: `${acct1},${acct2},invalid` },
        valid,
      ),
    ).toEqual([acct1, acct2]);
    expect(
      parseLogbookAccountIdsFromParams({ accountId: acct1 }, valid),
    ).toEqual([acct1]);
    expect(parseLogbookAccountIdsFromParams({}, valid)).toEqual([]);
  });

  it("parses years with legacy single param fallback", () => {
    const valid = new Set([2023, 2024, 2025]);
    expect(
      parseLogbookYearsFromParams(
        { years: "2024,2025" },
        valid,
        parseLogbookYearFilter,
      ),
    ).toEqual([2025, 2024]);
    expect(
      parseLogbookYearsFromParams(
        { year: "2023" },
        valid,
        parseLogbookYearFilter,
      ),
    ).toEqual([2023]);
  });

  it("formats year and account selection labels", () => {
    expect(formatYearRangeLabel([])).toBe("All years");
    expect(formatYearRangeLabel([2024])).toBe("2024");
    expect(formatYearRangeLabel([2024, 2025, 2026])).toBe("2024–2026");
    expect(formatYearRangeLabel([2022, 2024])).toBe("2022, 2024");
    expect(formatYearRangeLabel([2020, 2022, 2024])).toBe("3 years");

    expect(formatAccountSelectionLabel([])).toBe("All accounts");
    expect(formatAccountSelectionLabel(["Broker"])).toBe("Broker");
    expect(formatAccountSelectionLabel(["A", "B"])).toBe("A, B");
    expect(formatAccountSelectionLabel(["A", "B", "C"])).toBe("3 accounts");
  });

  it("only shows explicit selections as checked (empty = all, no boxes)", () => {
    expect(isMultiFilterOptionChecked([], "a")).toBe(false);
    expect(isMultiFilterOptionChecked([], "b")).toBe(false);
    expect(isMultiFilterOptionChecked(["a"], "a")).toBe(true);
    expect(isMultiFilterOptionChecked(["a"], "b")).toBe(false);
  });

  it("toggles multi-filter values with empty meaning all", () => {
    // From all (empty): first check filters to that value only.
    expect(toggleMultiFilterValue([], "b", ["a", "b", "c"])).toEqual(["b"]);
    // Completing the full set normalizes to empty (all).
    expect(toggleMultiFilterValue(["a", "c"], "b", ["a", "b", "c"])).toEqual(
      [],
    );
    // Uncheck last remaining → empty (all).
    expect(toggleMultiFilterValue(["a"], "a", ["a", "b"])).toEqual([]);
    // Check the other one when one selected → both = all → empty.
    expect(toggleMultiFilterValue(["a"], "b", ["a", "b"])).toEqual([]);
  });

  it("detects account filter params in the URL", () => {
    const acct = "00000000-0000-4000-8000-000000000001";
    expect(hasLogbookAccountsInUrl({ accounts: acct })).toBe(true);
    expect(hasLogbookAccountsInUrl({ accountId: acct })).toBe(true);
    expect(hasLogbookAccountsInUrl({})).toBe(false);
  });

  it("builds initial filter URL patch only for params missing from the URL", () => {
    const acct1 = "00000000-0000-4000-8000-000000000001";
    const acct2 = "00000000-0000-4000-8000-000000000002";
    const validAccounts = new Set([acct1, acct2]);
    const validYears = new Set([2024, 2025]);

    expect(
      buildLogbookInitialFilterUrlPatch({
        searchParams: {
          accounts: null,
          accountId: null,
          years: null,
          year: null,
          types: null,
          transactionType: null,
          query: null,
        },
        initialAccountIds: [acct1],
        initialYears: [2024],
        initialTypeFilters: ["buy"],
        initialQuery: "AAPL",
        validAccountIds: validAccounts,
        validYears,
        normalizeQuery: (query) => query.trim() || undefined,
      }),
    ).toEqual({
      accountFilters: [acct1],
      yearFilters: [2024],
      typeFilters: ["buy"],
      query: "AAPL",
    });

    expect(
      buildLogbookInitialFilterUrlPatch({
        searchParams: {
          accounts: acct2,
          accountId: null,
          years: "2025",
          year: null,
          types: "sell",
          transactionType: null,
          query: "msft",
        },
        initialAccountIds: [acct1],
        initialYears: [2024],
        initialTypeFilters: ["buy"],
        initialQuery: "AAPL",
        validAccountIds: validAccounts,
        validYears,
        normalizeQuery: (query) => query.trim() || undefined,
      }),
    ).toBeNull();
  });

  it("clears scope filter URL params for logbook and fleet", () => {
    const log = new URLSearchParams(
      "accounts=a&query=AMZN&transaction=tx-1&feed=AAPL&create=1",
    );
    clearLogbookScopeUrlParams(log);
    expect(log.toString()).toBe("create=1");

    const fleet = new URLSearchParams("highlight=SAP&accounts=a&view=equities");
    clearFleetScopeUrlParams(fleet);
    expect(fleet.toString()).toBe("view=equities");
  });
});

describe("attention filters", () => {
  it("drops the filter once nothing still matches", () => {
    expect(shouldRetainAttentionFilter(true, 2)).toBe(true);
    expect(shouldRetainAttentionFilter(true, 0)).toBe(false);
    expect(shouldRetainAttentionFilter(false, 3)).toBe(false);
  });

  it("keeps the control visible while the filter is on", () => {
    expect(showAttentionFilterControl(true, 0)).toBe(true);
    expect(showAttentionFilterControl(false, 0)).toBe(false);
    expect(showAttentionFilterControl(false, 1)).toBe(true);
  });

  it("keeps a section that a filter emptied", () => {
    expect(
      shouldShowFilteredSection({
        visibleCount: 0,
        poolCount: 4,
        hasActiveFilters: true,
      }),
    ).toBe(true);
    expect(
      shouldShowFilteredSection({
        visibleCount: 0,
        poolCount: 0,
        hasActiveFilters: true,
      }),
    ).toBe(false);
    expect(
      shouldShowFilteredSection({
        visibleCount: 0,
        poolCount: 4,
        hasActiveFilters: false,
      }),
    ).toBe(false);
    expect(
      shouldShowFilteredSection({
        visibleCount: 2,
        poolCount: 4,
        hasActiveFilters: false,
      }),
    ).toBe(true);
  });
});
