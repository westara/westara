import { describe, expect, it } from "vitest";

import {
  allocationDonutPaddingAngle,
  assignUniqueHoldingEquityFills,
  BRIDGE_ALLOC_MIN_BTC_DELTA_E,
  BRIDGE_HOLDING_EQUITY_FILLS,
  cssColorDeltaE76,
  holdingEquityFillIndex,
  isFillFarFromBitcoinOrange,
} from "@/lib/captain/bridge/bridge-allocation-fills-shared";
import { CAPTAIN_BTC_ORANGE } from "@/lib/captain/core/chart-colors-shared";

describe("assignUniqueHoldingEquityFills", () => {
  it("gives every equity a distinct colour even when hashes collide", () => {
    // Force a collision pool larger than one preferred slot.
    const symbols = BRIDGE_HOLDING_EQUITY_FILLS.map((_, i) => ({
      key: `eq:S${i}`,
      symbol: `S${i}`,
    }));
    // Duplicate preferred indices by picking symbols that share a hash slot
    // with the first — probe still yields unique fills.
    const fills = assignUniqueHoldingEquityFills(symbols);
    expect(fills.size).toBe(symbols.length);
    expect(new Set(fills.values()).size).toBe(symbols.length);
  });

  it("keeps a stable preferred hue when there is no collision", () => {
    const fills = assignUniqueHoldingEquityFills([
      { key: "eq:AAPL", symbol: "AAPL" },
    ]);
    const idx = holdingEquityFillIndex("AAPL");
    expect(fills.get("eq:AAPL")).toBe(BRIDGE_HOLDING_EQUITY_FILLS[idx]);
  });

  it("keeps Amazon far from Bitcoin orange", () => {
    const fills = assignUniqueHoldingEquityFills([
      { key: "eq:AMZN", symbol: "AMZN" },
    ]);
    const amzn = fills.get("eq:AMZN");
    expect(amzn).toBeTruthy();
    expect(isFillFarFromBitcoinOrange(amzn ?? "")).toBe(true);
    expect(
      cssColorDeltaE76(amzn ?? "", CAPTAIN_BTC_ORANGE),
    ).toBeGreaterThanOrEqual(BRIDGE_ALLOC_MIN_BTC_DELTA_E);
  });
});

describe("BRIDGE_HOLDING_EQUITY_FILLS vs Bitcoin orange", () => {
  it("keeps every palette slot outside the Bitcoin orange ΔE floor", () => {
    for (const fill of BRIDGE_HOLDING_EQUITY_FILLS) {
      expect(
        cssColorDeltaE76(fill, CAPTAIN_BTC_ORANGE),
        `${fill} too close to ${CAPTAIN_BTC_ORANGE}`,
      ).toBeGreaterThanOrEqual(BRIDGE_ALLOC_MIN_BTC_DELTA_E);
    }
  });

  it("treats Bitcoin orange as not far from itself", () => {
    expect(isFillFarFromBitcoinOrange(CAPTAIN_BTC_ORANGE)).toBe(false);
  });
});

describe("allocationDonutPaddingAngle", () => {
  it("targets an even 2px gap at the outer radius", () => {
    const angle = allocationDonutPaddingAngle(98, 2);
    expect(angle).toBeCloseTo((2 * 180) / (Math.PI * 98), 5);
    expect(allocationDonutPaddingAngle(0)).toBe(0);
  });
});
