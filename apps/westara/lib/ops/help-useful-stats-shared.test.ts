import { describe, expect, it } from "vitest";

import {
  buildHelpUsefulStatsSnapshot,
  clampHelpUsefulTopLimit,
  emptyHelpUsefulStatsSnapshot,
  formatHelpUsefulNoRate,
} from "./help-useful-stats-shared";

describe("clampHelpUsefulTopLimit", () => {
  it("clamps to 1..50", () => {
    expect(clampHelpUsefulTopLimit(15)).toBe(15);
    expect(clampHelpUsefulTopLimit(0)).toBe(1);
    expect(clampHelpUsefulTopLimit(100)).toBe(50);
    expect(clampHelpUsefulTopLimit(Number.NaN)).toBe(15);
  });
});

describe("buildHelpUsefulStatsSnapshot", () => {
  const asOf = "2026-08-12T12:00:00.000Z";

  it("returns empty when no rows", () => {
    const snap = buildHelpUsefulStatsSnapshot({ rows: [], asOf });
    expect(snap).toEqual(emptyHelpUsefulStatsSnapshot(asOf));
  });

  it("aggregates yes/no and ranks least / most helpful", () => {
    const snap = buildHelpUsefulStatsSnapshot({
      asOf,
      topLimit: 2,
      rows: [
        { itemId: "guide-a", value: "no", count: 5 },
        { itemId: "guide-a", value: "yes", count: 1 },
        { itemId: "guide-b", value: "no", count: 3 },
        { itemId: "guide-b", value: "yes", count: 10 },
        { itemId: "guide-c", value: "yes", count: 8 },
        { itemId: "ignore", value: "maybe", count: 9 },
      ],
    });

    expect(snap.guideCount).toBe(3);
    expect(snap.totalVotes).toBe(5 + 1 + 3 + 10 + 8);
    expect(snap.yesVotes).toBe(1 + 10 + 8);
    expect(snap.noVotes).toBe(5 + 3);
    expect(snap.leastHelpful.map((r) => r.itemId)).toEqual([
      "guide-a",
      "guide-b",
    ]);
    expect(snap.leastHelpful[0]?.noCount).toBe(5);
    expect(snap.mostHelpful.map((r) => r.itemId)).toEqual([
      "guide-b",
      "guide-c",
    ]);
  });

  it("computes noRate", () => {
    const snap = buildHelpUsefulStatsSnapshot({
      asOf,
      rows: [
        { itemId: "x", value: "yes", count: 1 },
        { itemId: "x", value: "no", count: 3 },
      ],
    });
    expect(snap.leastHelpful[0]?.noRate).toBe(0.75);
  });
});

describe("formatHelpUsefulNoRate", () => {
  it("formats percent or em dash", () => {
    expect(formatHelpUsefulNoRate(0.5)).toBe("50\u00a0%");
    expect(formatHelpUsefulNoRate(null)).toBe("—");
  });
});
