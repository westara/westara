import { describe, expect, it } from "vitest";

import {
  bridgeGoalGreenShare,
  bridgeGoalIsNear,
  bridgeGoalRingColor,
} from "@/lib/captain/bridge/bridge-goal-progress-shared";

describe("Sparziele: gold to green as the goal comes closer", () => {
  it("stays gold for the first half, then turns green step by step", () => {
    expect(bridgeGoalGreenShare(0, "on_track")).toBe(0);
    expect(bridgeGoalGreenShare(41, "on_track")).toBe(0);
    expect(bridgeGoalGreenShare(50, "on_track")).toBe(0);
    expect(bridgeGoalGreenShare(75, "on_track")).toBe(50);
    expect(bridgeGoalGreenShare(95, "on_track")).toBe(90);
  });

  it("is fully green once reached and quiet when the date passed", () => {
    expect(bridgeGoalGreenShare(100, "reached")).toBe(100);
    expect(bridgeGoalGreenShare(80, "date_passed")).toBe(0);
  });

  it("marks nearly there from 90 %, only while the goal is open", () => {
    expect(bridgeGoalIsNear(89.9, "on_track")).toBe(false);
    expect(bridgeGoalIsNear(90, "on_track")).toBe(true);
    expect(bridgeGoalIsNear(100, "reached")).toBe(false);
    expect(bridgeGoalIsNear(95, "date_passed")).toBe(false);
    expect(bridgeGoalIsNear(Number.NaN, "on_track")).toBe(false);
  });

  it("paints gold, a mix, or the dashboard green", () => {
    expect(bridgeGoalRingColor(0)).toBe("var(--captain-gold)");
    expect(bridgeGoalRingColor(100)).toBe("var(--dash-room)");
    expect(bridgeGoalRingColor(40)).toBe(
      "color-mix(in oklch, var(--dash-room) 40%, var(--captain-gold))",
    );
  });
});
