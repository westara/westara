import { describe, expect, it } from "vitest";

import {
  spendHeroPeriodProgress,
  spendHeroTodayIso,
} from "@/lib/captain/budget/budget-spend-hero-shared";

const monthEdge = new Date("2026-01-31T23:30:00Z");
const laLateEvening = new Date("2026-02-01T07:30:00Z");

describe("spendHeroTodayIso", () => {
  it("follows the profile time zone", () => {
    expect(spendHeroTodayIso("Europe/Berlin", monthEdge)).toBe("2026-02-01");
    expect(spendHeroTodayIso("America/New_York", monthEdge)).toBe("2026-01-31");
    expect(spendHeroTodayIso("America/Los_Angeles", monthEdge)).toBe(
      "2026-01-31",
    );
  });

  it("stays on the previous day in Los Angeles near local midnight", () => {
    expect(spendHeroTodayIso("America/Los_Angeles", laLateEvening)).toBe(
      "2026-01-31",
    );
    expect(spendHeroTodayIso("Europe/Berlin", laLateEvening)).toBe(
      "2026-02-01",
    );
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["empty", ""],
    ["blank", "   "],
    ["invalid", "Not/AZone"],
  ])("falls back to Berlin for a %s zone", (_label, zone) => {
    expect(spendHeroTodayIso(zone, monthEdge)).toBe(
      spendHeroTodayIso("Europe/Berlin", monthEdge),
    );
    expect(spendHeroTodayIso(zone, monthEdge)).toBe("2026-02-01");
  });

  it("changes period progress with the zone", () => {
    const berlin = spendHeroTodayIso("Europe/Berlin", monthEdge);
    const newYork = spendHeroTodayIso("America/New_York", monthEdge);
    // Berlin already sits in February; New York is on the last day of January.
    expect(spendHeroPeriodProgress(2026, 1, berlin)).toBeNull();
    expect(spendHeroPeriodProgress(2026, 1, newYork)).toMatchObject({
      day: 31,
      days: 31,
      elapsedPct: 100,
    });
    expect(spendHeroPeriodProgress(2026, 2, berlin)).toMatchObject({
      day: 1,
      days: 28,
    });
    expect(spendHeroPeriodProgress(2026, 2, newYork)).toBeNull();
  });
});
