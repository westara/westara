import { describe, expect, it } from "vitest";

import {
  assetClassLabel,
  FLEET_EQUITY_ASSET_CLASS_FILTER_OPTIONS,
  RADAR_ASSET_CLASS_OPTIONS,
  resolveDefaultAssetClassForSymbol,
  SELECTABLE_ASSET_CLASS_OPTIONS,
} from "@/lib/captain/core/asset-class-shared";

describe("asset-class-shared", () => {
  it("labels bitcoin as Bitcoin", () => {
    expect(assetClassLabel("bitcoin")).toBe("Bitcoin");
    expect(assetClassLabel("us_equity")).toBe("US-listed");
    expect(assetClassLabel("eu_equity")).toBe("Europe-listed");
  });

  it("normalizes legacy crypto enum rows", () => {
    expect(assetClassLabel("crypto")).toBe("Bitcoin");
  });

  it("omits Bitcoin from selectable asset classes", () => {
    expect(SELECTABLE_ASSET_CLASS_OPTIONS.map((o) => o.value)).not.toContain(
      "bitcoin",
    );
  });

  it("limits fleet equity filters to equities only", () => {
    const values = FLEET_EQUITY_ASSET_CLASS_FILTER_OPTIONS.map((o) => o.value);
    expect(values).not.toContain("bitcoin");
    expect(values).not.toContain("cash");
    expect(values).toContain("all");
    expect(values).toContain("us_equity");
    expect(values).toContain("eu_equity");
    expect(values).toContain("etf");
    expect(values).toContain("other");
  });

  it("limits radar filters to equities only", () => {
    const values = RADAR_ASSET_CLASS_OPTIONS.map((o) => o.value);
    expect(values).not.toContain("bitcoin");
    expect(values).not.toContain("cash");
    expect(values).toContain("us_equity");
    expect(values).toEqual(
      FLEET_EQUITY_ASSET_CLASS_FILTER_OPTIONS.map((o) => o.value),
    );
  });

  it("resolves BTC symbol to bitcoin asset class", () => {
    expect(resolveDefaultAssetClassForSymbol("BTC")).toBe("bitcoin");
    expect(resolveDefaultAssetClassForSymbol("btc_wallet")).toBe("us_equity");
    expect(resolveDefaultAssetClassForSymbol("BTC", "btc_wallet")).toBe(
      "bitcoin",
    );
  });
});
