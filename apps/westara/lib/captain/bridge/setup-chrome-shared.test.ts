import { describe, expect, it } from "vitest";

import {
  clampGettingStartedChromeDays,
  DEFAULT_GETTING_STARTED_CHROME_DAYS,
  effectiveGettingStartedChromeDays,
  LEGACY_GETTING_STARTED_CHROME_SEED_DAYS,
  setupChromeRingModel,
  shouldShowSetupChrome,
} from "@/lib/captain/bridge/setup-chrome-shared";

describe("setup-chrome-shared", () => {
  it("clamps chrome days", () => {
    expect(clampGettingStartedChromeDays(100)).toBe(100);
    expect(clampGettingStartedChromeDays(-5)).toBe(0);
    expect(clampGettingStartedChromeDays(99999)).toBe(3650);
    expect(clampGettingStartedChromeDays("80")).toBe(80);
    expect(clampGettingStartedChromeDays("x")).toBe(
      DEFAULT_GETTING_STARTED_CHROME_DAYS,
    );
  });

  it("always shows when checklist incomplete", () => {
    expect(
      shouldShowSetupChrome({
        allResolved: false,
        windowDays: 0,
        anchorAt: null,
      }),
    ).toBe(true);
  });

  it("hides when complete and window is 0", () => {
    expect(
      shouldShowSetupChrome({
        allResolved: true,
        windowDays: 0,
        anchorAt: new Date().toISOString(),
      }),
    ).toBe(false);
  });

  it("shows when complete within window days", () => {
    const now = new Date("2026-08-06T12:00:00.000Z");
    const anchor = new Date("2026-07-01T12:00:00.000Z"); // ~36 days
    expect(
      shouldShowSetupChrome({
        allResolved: true,
        windowDays: 100,
        anchorAt: anchor,
        now,
      }),
    ).toBe(true);
  });

  it("uses 14 days after completion unless Ops saved another window", () => {
    expect(DEFAULT_GETTING_STARTED_CHROME_DAYS).toBe(14);
    expect(LEGACY_GETTING_STARTED_CHROME_SEED_DAYS).toBe(100);
    const now = new Date("2026-08-15T12:00:00.000Z");
    const day14 = new Date("2026-08-01T12:00:00.000Z");
    const day15 = new Date("2026-07-31T12:00:00.000Z");
    expect(
      shouldShowSetupChrome({
        allResolved: true,
        windowDays: DEFAULT_GETTING_STARTED_CHROME_DAYS,
        anchorAt: day14,
        now,
      }),
    ).toBe(true);
    expect(
      shouldShowSetupChrome({
        allResolved: true,
        windowDays: DEFAULT_GETTING_STARTED_CHROME_DAYS,
        anchorAt: day15,
        now,
      }),
    ).toBe(false);
    expect(
      effectiveGettingStartedChromeDays({
        storedDays: 100,
        updatedBy: null,
      }),
    ).toEqual({ gettingStartedChromeDays: 14, legacySeed: true });
    expect(
      effectiveGettingStartedChromeDays({
        storedDays: 100,
        updatedBy: "ops-user",
      }),
    ).toEqual({ gettingStartedChromeDays: 100, legacySeed: false });
    expect(
      effectiveGettingStartedChromeDays({
        storedDays: 30,
        updatedBy: "ops-user",
      }),
    ).toEqual({ gettingStartedChromeDays: 30, legacySeed: false });
    expect(
      effectiveGettingStartedChromeDays({
        storedDays: 30,
        updatedBy: null,
      }),
    ).toEqual({ gettingStartedChromeDays: 30, legacySeed: false });
  });

  it("hides when complete outside window", () => {
    const now = new Date("2026-08-06T12:00:00.000Z");
    const anchor = new Date("2025-01-01T12:00:00.000Z");
    expect(
      shouldShowSetupChrome({
        allResolved: true,
        windowDays: 100,
        anchorAt: anchor,
        now,
      }),
    ).toBe(false);
  });

  it("builds ring model for remaining count and ratio", () => {
    expect(setupChromeRingModel(1, 4)).toEqual({
      ratio: 0.25,
      remaining: 3,
      complete: false,
    });
    expect(setupChromeRingModel(4, 4)).toEqual({
      ratio: 1,
      remaining: 0,
      complete: true,
    });
    expect(setupChromeRingModel(0, 0)).toEqual({
      ratio: 0,
      remaining: 0,
      complete: true,
    });
    // All todos done but coming_soon still in total → ✓ via allResolved
    expect(
      setupChromeRingModel({ completed: 5, total: 6, allResolved: true }),
    ).toEqual({
      ratio: 1,
      remaining: 0,
      complete: true,
    });
    // 4 done, 1 todo, 1 coming_soon → remaining 2
    expect(
      setupChromeRingModel({ completed: 4, total: 6, allResolved: false }),
    ).toEqual({
      ratio: 4 / 6,
      remaining: 2,
      complete: false,
    });
  });
});
