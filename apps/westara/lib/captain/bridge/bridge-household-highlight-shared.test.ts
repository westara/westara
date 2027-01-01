import { afterEach, describe, expect, it, vi } from "vitest";

import {
  householdCategoryMatchesHighlight,
  readBridgeHouseholdCategoryHighlight,
  resolveHouseholdTachoCategoryTint,
  subscribeBridgeHouseholdCategoryHighlight,
  summarizeHouseholdTachoSegment,
  writeBridgeHouseholdCategoryHighlight,
} from "@/lib/captain/bridge/bridge-household-highlight-shared";
import { BRIDGE_PLAN_GAUGE_TAIL_KEY } from "@/lib/captain/bridge/bridge-plan-gauge-shared";

describe("bridge-household-highlight-shared", () => {
  afterEach(() => {
    writeBridgeHouseholdCategoryHighlight(null);
  });

  it("notifies subscribers only when the active category changes", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeBridgeHouseholdCategoryHighlight(listener);

    expect(readBridgeHouseholdCategoryHighlight()).toBeNull();
    writeBridgeHouseholdCategoryHighlight("  ");
    expect(listener).not.toHaveBeenCalled();

    writeBridgeHouseholdCategoryHighlight("Traveling");
    expect(readBridgeHouseholdCategoryHighlight()).toBe("Traveling");
    expect(listener).toHaveBeenCalledTimes(1);

    writeBridgeHouseholdCategoryHighlight("Traveling");
    expect(listener).toHaveBeenCalledTimes(1);

    writeBridgeHouseholdCategoryHighlight(null);
    expect(readBridgeHouseholdCategoryHighlight()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);

    writeBridgeHouseholdCategoryHighlight("Groceries");
    expect(readBridgeHouseholdCategoryHighlight()).toBe("Groceries");
    unsubscribe();
    expect(readBridgeHouseholdCategoryHighlight()).toBeNull();
    writeBridgeHouseholdCategoryHighlight("Rent");
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("resolves real Westara category tint tokens for tacho hover", () => {
    expect(resolveHouseholdTachoCategoryTint("Rent")).toBe(
      "var(--captain-tile-navy)",
    );
    expect(resolveHouseholdTachoCategoryTint("Traveling")).toBe(
      "var(--captain-tile-leisure)",
    );
    expect(resolveHouseholdTachoCategoryTint("Groceries")).toBe(
      "var(--captain-tile-groceries)",
    );
    expect(resolveHouseholdTachoCategoryTint("Subscriptions")).toBe(
      "var(--captain-tile-services)",
    );
    expect(resolveHouseholdTachoCategoryTint(BRIDGE_PLAN_GAUGE_TAIL_KEY)).toBe(
      "var(--captain-tile-move)",
    );
    expect(resolveHouseholdTachoCategoryTint("__spend")).toBe(
      "var(--captain-gold)",
    );
  });

  it("computes segment Euro amount and spend share cleanly", () => {
    const seg = summarizeHouseholdTachoSegment({
      partLength: 0.25,
      totalLength: 0.8,
      spend: 8000,
    });
    expect(seg.amount).toBeCloseTo(2500, 6);
    expect(seg.sharePct).toBeCloseTo(31.25, 6);

    expect(
      summarizeHouseholdTachoSegment({
        partLength: 0,
        totalLength: 0.8,
        spend: 8000,
      }),
    ).toEqual({ amount: 0, sharePct: 0 });
    expect(
      summarizeHouseholdTachoSegment({
        partLength: 0.2,
        totalLength: 0,
        spend: 8000,
      }),
    ).toEqual({ amount: 0, sharePct: 0 });

    const exact = summarizeHouseholdTachoSegment({
      partLength: 0.142,
      totalLength: 1,
      spend: 8558.64,
      exactAmount: 1214.56,
    });
    expect(exact.amount).toBe(1214.56);
    expect(exact.sharePct).toBeCloseTo((1214.56 / 8558.64) * 100, 6);
  });

  it("matches Kategorien rows case-insensitively and ignores grouped tail", () => {
    expect(householdCategoryMatchesHighlight("Traveling", "traveling")).toBe(
      true,
    );
    expect(householdCategoryMatchesHighlight("Rent", "Traveling")).toBe(false);
    expect(
      householdCategoryMatchesHighlight("Other", BRIDGE_PLAN_GAUGE_TAIL_KEY),
    ).toBe(false);
    expect(householdCategoryMatchesHighlight("Rent", "__spend")).toBe(false);
    expect(householdCategoryMatchesHighlight("Rent", null)).toBe(false);
  });
});
