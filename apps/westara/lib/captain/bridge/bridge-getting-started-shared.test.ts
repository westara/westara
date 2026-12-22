import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isRecentOnboarding } from "@/lib/captain/bridge/bridge-getting-started-shared";

describe("bridge-getting-started-shared", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("isRecentOnboarding", () => {
    it("returns false when completedAt is missing or invalid", () => {
      expect(isRecentOnboarding(null)).toBe(false);
      expect(isRecentOnboarding(undefined)).toBe(false);
      expect(isRecentOnboarding("not-a-date")).toBe(false);
    });

    it("returns true within the default 14-day window", () => {
      const completedAt = new Date("2026-07-03T12:00:00.000Z").toISOString();
      expect(isRecentOnboarding(completedAt)).toBe(true);
    });

    it("returns false after the default window elapses", () => {
      const completedAt = new Date("2026-06-25T11:59:59.999Z").toISOString();
      expect(isRecentOnboarding(completedAt)).toBe(false);
    });

    it("returns false for future completion timestamps", () => {
      const completedAt = new Date("2026-07-11T12:00:00.000Z").toISOString();
      expect(isRecentOnboarding(completedAt)).toBe(false);
    });

    it("respects a custom withinMs window", () => {
      const completedAt = new Date("2026-07-09T12:00:00.000Z").toISOString();
      const oneDayMs = 24 * 60 * 60 * 1000;
      expect(isRecentOnboarding(completedAt, oneDayMs)).toBe(false);
      expect(isRecentOnboarding(completedAt, 2 * oneDayMs)).toBe(true);
    });
  });
});
