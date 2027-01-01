import { afterEach, describe, expect, it, vi } from "vitest";

import {
  accountRowMatchesHighlight,
  highlightTargetForAccountRow,
  highlightTargetForAllocationKey,
  highlightTargetForDriverSymbol,
  readBridgeHighlightTarget,
  resolveAllocationSliceKeyForHighlight,
  subscribeBridgeHighlightTarget,
  writeBridgeHighlightTarget,
} from "@/lib/captain/bridge/bridge-highlight-shared";

describe("bridge-highlight-shared", () => {
  afterEach(() => {
    writeBridgeHighlightTarget(null);
  });

  it("notifies subscribers only when the active highlight target changes", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeBridgeHighlightTarget(listener);

    expect(readBridgeHighlightTarget()).toBeNull();
    writeBridgeHighlightTarget(null);
    expect(listener).not.toHaveBeenCalled();

    writeBridgeHighlightTarget("btc");
    expect(readBridgeHighlightTarget()).toBe("btc");
    expect(listener).toHaveBeenCalledTimes(1);

    writeBridgeHighlightTarget("btc");
    expect(listener).toHaveBeenCalledTimes(1);

    writeBridgeHighlightTarget("eq:AMZN");
    expect(readBridgeHighlightTarget()).toBe("eq:AMZN");
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    expect(readBridgeHighlightTarget()).toBeNull();
    writeBridgeHighlightTarget(null);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("maps Konten summary rows onto cross-card highlight targets", () => {
    expect(highlightTargetForAccountRow("giro")).toBe("cash");
    expect(highlightTargetForAccountRow("savings")).toBe("cash");
    expect(highlightTargetForAccountRow("bausparen")).toBe("cash");
    expect(highlightTargetForAccountRow("cashOnHand")).toBe("cash");
    expect(highlightTargetForAccountRow("bitcoin")).toBe("btc");
    expect(highlightTargetForAccountRow("depot")).toBe("equity");
    expect(highlightTargetForAccountRow("membership")).toBe("other");
    expect(highlightTargetForAccountRow("other")).toBe("other");
    expect(highlightTargetForAccountRow("illiquidHome")).toBeNull();
  });

  it("separates Bitcoin XBT from Bitcoin BTC when mapping Today drivers", () => {
    expect(highlightTargetForDriverSymbol("BTC")).toBe("btc");
    expect(highlightTargetForDriverSymbol("XBT")).toBe("xbt");
    expect(highlightTargetForDriverSymbol("BTCB2")).toBe("xbt");
    expect(highlightTargetForDriverSymbol(" amzn ")).toBe("eq:AMZN");
    expect(highlightTargetForDriverSymbol("   ")).toBeNull();
  });

  it("maps Allokation slice keys back to shared highlight targets", () => {
    expect(highlightTargetForAllocationKey("cash")).toBe("cash");
    expect(highlightTargetForAllocationKey("cash:EUR")).toBe("cash");
    expect(highlightTargetForAllocationKey("btc")).toBe("btc");
    expect(highlightTargetForAllocationKey("bitcoin")).toBe("btc");
    expect(highlightTargetForAllocationKey("xbt")).toBe("xbt");
    expect(highlightTargetForAllocationKey("equity")).toBe("equity");
    expect(highlightTargetForAllocationKey("etf")).toBe("equity");
    expect(highlightTargetForAllocationKey("eq:AMZN")).toBe("eq:AMZN");
    expect(highlightTargetForAllocationKey("other")).toBe("other");
    expect(highlightTargetForAllocationKey("unknown")).toBeNull();
    expect(highlightTargetForAllocationKey(null)).toBeNull();
  });

  it("resolves Allocation slice keys in both Positions and Classes views", () => {
    const positionSlices = [
      { key: "btc" },
      { key: "eq:AMZN" },
      { key: "cash" },
      { key: "other" },
    ];
    expect(resolveAllocationSliceKeyForHighlight(positionSlices, "btc")).toBe(
      "btc",
    );
    expect(
      resolveAllocationSliceKeyForHighlight(positionSlices, "eq:amzn"),
    ).toBe("eq:AMZN");
    expect(resolveAllocationSliceKeyForHighlight(positionSlices, "cash")).toBe(
      "cash",
    );
    expect(resolveAllocationSliceKeyForHighlight(positionSlices, null)).toBe(
      null,
    );

    const classSlices = [
      { key: "bitcoin" },
      { key: "equity" },
      { key: "cash:EUR" },
    ];
    expect(resolveAllocationSliceKeyForHighlight(classSlices, "btc")).toBe(
      "bitcoin",
    );
    expect(resolveAllocationSliceKeyForHighlight(classSlices, "cash")).toBe(
      "cash:EUR",
    );
    expect(resolveAllocationSliceKeyForHighlight(classSlices, "equity")).toBe(
      "equity",
    );
    expect(resolveAllocationSliceKeyForHighlight(classSlices, "eq:AMZN")).toBe(
      "equity",
    );
  });

  it("matches Konten rows including individual equity drivers under Depots", () => {
    expect(accountRowMatchesHighlight("giro", "cash")).toBe(true);
    expect(accountRowMatchesHighlight("bitcoin", "btc")).toBe(true);
    expect(accountRowMatchesHighlight("depot", "equity")).toBe(true);
    expect(accountRowMatchesHighlight("depot", "eq:AMZN")).toBe(true);
    expect(accountRowMatchesHighlight("giro", "btc")).toBe(false);
    expect(accountRowMatchesHighlight("illiquidHome", "equity")).toBe(false);
    expect(accountRowMatchesHighlight("depot", null)).toBe(false);
  });
});
