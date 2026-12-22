import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isRecentForNavHints,
  navHintForHref,
  shouldShowNavHints,
  sidebarNavHintsVisible,
} from "@/lib/captain/nav/nav-hints-shared";
import enMessages from "@/messages/en.json";

const NAV_HINTS = enMessages.nav.hints;

describe("nav-hints-shared", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-10T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("isRecentForNavHints", () => {
    it("returns false when completedAt is missing", () => {
      expect(isRecentForNavHints(null)).toBe(false);
    });

    it("returns true within seven days of onboarding", () => {
      const completedAt = new Date("2026-07-05T12:00:00.000Z").toISOString();
      expect(isRecentForNavHints(completedAt)).toBe(true);
    });

    it("returns false after seven days", () => {
      const completedAt = new Date("2026-07-02T11:59:59.999Z").toISOString();
      expect(isRecentForNavHints(completedAt)).toBe(false);
    });
  });

  describe("navHintForHref", () => {
    it("resolves hints by pathname without query from messages catalog", () => {
      // Contract: lookup uses pathname only; copy lives in messages/{locale}.json.
      expect(navHintForHref("/budget/spend?year=2026", NAV_HINTS)).toBe(
        NAV_HINTS["/budget/spend"],
      );
      expect(navHintForHref("/bridge", NAV_HINTS)).toBe(NAV_HINTS["/bridge"]);
      expect(NAV_HINTS["/bridge"]).toBeTruthy();
      expect(NAV_HINTS["/budget/spend"]).toBeTruthy();
    });

    it("keeps Sachwerte off the accounts subtitle", () => {
      const illiquid = NAV_HINTS["/accounts?view=illiquid"];
      expect(illiquid).toBe("Homes, gold, and other valuables");
      expect(navHintForHref("/accounts?view=illiquid", NAV_HINTS)).toBe(
        illiquid,
      );
      expect(
        navHintForHref("/accounts?view=illiquid&person=me", NAV_HINTS),
      ).toBe(illiquid);
      expect(navHintForHref("/accounts", NAV_HINTS)).toBe(
        NAV_HINTS["/accounts"],
      );
      expect(navHintForHref("/accounts?person=me", NAV_HINTS)).toBe(
        NAV_HINTS["/accounts"],
      );
      expect(illiquid).not.toBe(NAV_HINTS["/accounts"]);
    });

    it("covers the Berichte sidebar row from the catalog", () => {
      expect(navHintForHref("/reports", NAV_HINTS)).toBe(NAV_HINTS["/reports"]);
      expect(NAV_HINTS["/reports"]).toBeTruthy();
      expect(navHintForHref("/reports/aum", NAV_HINTS)).toBeUndefined();
    });
  });

  describe("shouldShowNavHints", () => {
    it("is false without recent onboarding", () => {
      expect(shouldShowNavHints(null)).toBe(false);
    });
  });

  describe("sidebarNavHintsVisible", () => {
    const recent = new Date("2026-07-08T12:00:00.000Z").toISOString();
    const older = new Date("2026-06-01T12:00:00.000Z").toISOString();

    it("hides the lines under nav items for a demo household", () => {
      expect(
        sidebarNavHintsVisible({
          completedAt: recent,
          dismissed: false,
          demoHousehold: true,
        }),
      ).toBe(false);
    });

    it("shows the lines for a non-demo household in the first week", () => {
      expect(
        sidebarNavHintsVisible({
          completedAt: recent,
          dismissed: false,
          demoHousehold: false,
        }),
      ).toBe(true);
      expect(
        sidebarNavHintsVisible({
          completedAt: recent,
          dismissed: false,
        }),
      ).toBe(true);
    });

    it("keeps dismiss and the seven-day window for everyone else", () => {
      expect(
        sidebarNavHintsVisible({
          completedAt: recent,
          dismissed: true,
          demoHousehold: false,
        }),
      ).toBe(false);
      expect(
        sidebarNavHintsVisible({
          completedAt: older,
          dismissed: false,
          demoHousehold: false,
        }),
      ).toBe(false);
    });
  });
});
