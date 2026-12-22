import { describe, expect, it } from "vitest";

import {
  allocationClassKeyForHolding,
  allocationClassKeyFromAssetClass,
  allocationRegionKeyFromAssetClass,
  BRIDGE_ALLOCATION_MIN_SLICE_PCT,
  foldAllocationSlicesBelowPct,
  formatHoldingShortDisplayName,
} from "@/lib/captain/bridge/bridge-allocation-class-shared";

describe("allocationClassKeyFromAssetClass", () => {
  it("rolls listing regions into equity and keeps true classes", () => {
    expect(allocationClassKeyFromAssetClass("us_equity")).toBe("equity");
    expect(allocationClassKeyFromAssetClass("eu_equity")).toBe("equity");
    expect(allocationClassKeyFromAssetClass("etf")).toBe("etf");
    expect(allocationClassKeyFromAssetClass("bitcoin")).toBe("bitcoin");
    expect(allocationClassKeyFromAssetClass("cash")).toBe("cash");
    expect(allocationClassKeyFromAssetClass("other")).toBe("other");
    expect(allocationClassKeyFromAssetClass("crypto")).toBe("bitcoin");
  });
});

describe("allocationClassKeyForHolding", () => {
  it("keeps Bitcoin on bitcoin and books BTCB2 as xbt", () => {
    expect(
      allocationClassKeyForHolding({
        assetClass: "bitcoin",
        symbol: "BTC",
      }),
    ).toBe("bitcoin");
    expect(
      allocationClassKeyForHolding({
        assetClass: "bitcoin",
        symbol: "XBT",
      }),
    ).toBe("bitcoin");
    expect(
      allocationClassKeyForHolding({
        assetClass: "bitcoin",
        symbol: "BTCB2",
      }),
    ).toBe("xbt");
    expect(allocationClassKeyFromAssetClass("bitcoin")).toBe("bitcoin");
  });

  it("puts a report-priced fund in Fonds", () => {
    expect(
      allocationClassKeyForHolding({
        assetClass: "other",
        quoteMode: "statement",
        symbol: "849105",
      }),
    ).toBe("fund");
  });

  it("reclasses a listed gold ETC and leaves miners and plain ETFs", () => {
    expect(
      allocationClassKeyForHolding({
        assetClass: "eu_equity",
        isin: "DE000A0S9GB0",
        name: "Xetra-Gold",
        symbol: "4GLD",
      }),
    ).toBe("precious_metals");
    expect(
      allocationClassKeyForHolding({
        assetClass: "etf",
        isin: "IE00B4L5Y983",
        name: "iShares Core MSCI World",
        symbol: "EUNL",
      }),
    ).toBe("etf");
    expect(
      allocationClassKeyForHolding({
        assetClass: "etf",
        name: "VanEck Gold Miners UCITS ETF",
        symbol: "GDX",
      }),
    ).toBe("etf");
    expect(allocationClassKeyFromAssetClass("etf")).toBe("etf");
    expect(allocationClassKeyFromAssetClass("other")).toBe("other");
  });
});

describe("allocationRegionKeyFromAssetClass", () => {
  it("returns only listing-market regions", () => {
    expect(allocationRegionKeyFromAssetClass("us_equity")).toBe("us_equity");
    expect(allocationRegionKeyFromAssetClass("eu_equity")).toBe("eu_equity");
    expect(allocationRegionKeyFromAssetClass("etf")).toBeNull();
    expect(allocationRegionKeyFromAssetClass("cash")).toBeNull();
  });
});

describe("formatHoldingShortDisplayName", () => {
  it("strips legal noise and title-cases ALL-CAPS heads", () => {
    expect(
      formatHoldingShortDisplayName("TESLA INC. REGISTERED SHARES D…"),
    ).toBe("Tesla");
    expect(
      formatHoldingShortDisplayName("BOOKING HOLDINGS INC. REGISTERED SHARES"),
    ).toBe("Booking Holdings");
    expect(formatHoldingShortDisplayName("Amazon.com Inc")).toBe("Amazon.com");
    expect(formatHoldingShortDisplayName("Bitcoin")).toBe("Bitcoin");
    expect(formatHoldingShortDisplayName(null)).toBeNull();
    expect(formatHoldingShortDisplayName("  ")).toBeNull();
  });
});

describe("foldAllocationSlicesBelowPct", () => {
  it("folds slices under the min weight into other", () => {
    const total = 100_000;
    type Row = {
      key: string;
      value: number;
      pct: number;
      otherCount?: number;
    };
    const folded = foldAllocationSlicesBelowPct<Row>(
      [
        { key: "bitcoin", value: 40_000, pct: 40 },
        { key: "equity", value: 55_000, pct: 55 },
        { key: "etf", value: 2_000, pct: 2 },
        { key: "cash", value: 3_000, pct: 3 },
      ],
      total,
      {
        minPct: BRIDGE_ALLOCATION_MIN_SLICE_PCT,
        createOther: (row) => ({ key: "other", ...row }),
        mergeOther: (_existing, row) => ({ key: "other", ...row }),
      },
    );

    expect(folded.map((s) => s.key)).toEqual([
      "bitcoin",
      "equity",
      "cash",
      "other",
    ]);
    expect(folded.find((s) => s.key === "other")?.value).toBe(2_000);
    expect(folded.find((s) => s.key === "other")?.otherCount).toBe(1);
  });

  it("folds a 2% precious-metals slice into other", () => {
    const total = 100_000;
    type Row = {
      key: string;
      value: number;
      pct: number;
      otherCount?: number;
    };
    const folded = foldAllocationSlicesBelowPct<Row>(
      [
        { key: "equity", value: 98_000, pct: 98 },
        { key: "precious_metals", value: 2_000, pct: 2 },
      ],
      total,
      {
        minPct: BRIDGE_ALLOCATION_MIN_SLICE_PCT,
        createOther: (row) => ({ key: "other", ...row }),
        mergeOther: (_existing, row) => ({ key: "other", ...row }),
      },
    );
    expect(folded.map((slice) => slice.key)).toEqual(["equity", "other"]);
    expect(folded.find((slice) => slice.key === "other")?.value).toBe(2_000);
  });

  it("merges into an existing other row", () => {
    const total = 10_000;
    const folded = foldAllocationSlicesBelowPct(
      [
        { key: "equity", value: 9_500, pct: 95 },
        { key: "etf", value: 200, pct: 2 },
        { key: "other", value: 300, pct: 3, otherCount: 2 },
      ],
      total,
      {
        createOther: (row) => ({ key: "other", ...row }),
        mergeOther: (existing, row) => ({
          ...existing,
          value: row.value,
          pct: row.pct,
          otherCount: row.otherCount,
        }),
      },
    );

    expect(folded).toHaveLength(2);
    expect(folded[1]).toMatchObject({
      key: "other",
      value: 500,
      otherCount: 3,
    });
  });
});
