import { describe, expect, it, vi } from "vitest";

import {
  acknowledgeFamilyWealthLiveMoment,
  buildFamilyWealthLiveMomentHero,
  buildFamilyWealthLiveMomentMetric,
  markFamilyWealthLiveMomentPending,
  shouldShowFamilyWealthLiveMoment,
} from "@/lib/captain/core/family-wealth-live-moment-shared";

function installStorageMock() {
  const local = new Map<string, string>();
  const session = new Map<string, string>();
  const localStorageMock = {
    getItem: (key: string) => local.get(key) ?? null,
    setItem: (key: string, value: string) => {
      local.set(key, value);
    },
    removeItem: (key: string) => {
      local.delete(key);
    },
  };
  const sessionStorageMock = {
    getItem: (key: string) => session.get(key) ?? null,
    setItem: (key: string, value: string) => {
      session.set(key, value);
    },
    removeItem: (key: string) => {
      session.delete(key);
    },
  };
  vi.stubGlobal("window", {
    localStorage: localStorageMock,
    sessionStorage: sessionStorageMock,
    dispatchEvent: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  vi.stubGlobal("localStorage", localStorageMock);
  vi.stubGlobal("sessionStorage", sessionStorageMock);
  return { local, session };
}

describe("family-wealth-live-moment-shared", () => {
  it("shows the moment when pending and picture is complete", () => {
    const { session } = installStorageMock();
    session.set("captain.family-wealth.live-moment.pending", "1");

    expect(
      shouldShowFamilyWealthLiveMoment({
        hasPortfolio: true,
        hasHousehold: true,
      }),
    ).toBe(true);

    vi.unstubAllGlobals();
  });

  it("shows for household focus without portfolio when cash is linked", () => {
    const { session } = installStorageMock();
    session.set("captain.family-wealth.live-moment.pending", "1");

    expect(
      shouldShowFamilyWealthLiveMoment(
        {
          hasPortfolio: false,
          hasHousehold: true,
          hasCashLinked: true,
        },
        "household",
      ),
    ).toBe(true);

    expect(
      shouldShowFamilyWealthLiveMoment(
        {
          hasPortfolio: false,
          hasHousehold: true,
          hasCashLinked: true,
        },
        "unified",
      ),
    ).toBe(false);

    vi.unstubAllGlobals();
  });

  it("hides after acknowledgment", () => {
    const { local, session } = installStorageMock();
    session.set("captain.family-wealth.live-moment.pending", "1");
    local.set("captain.family-wealth.live-moment.ack", "1");

    expect(
      shouldShowFamilyWealthLiveMoment({
        hasPortfolio: true,
        hasHousehold: true,
      }),
    ).toBe(false);

    vi.unstubAllGlobals();
  });

  it("highlights total family wealth with ready-to-assign subline", () => {
    const hero = buildFamilyWealthLiveMomentHero({
      hasPortfolio: true,
      hasHousehold: true,
      availableCash: 1250,
      totalAum: 250_000,
    });
    expect(hero?.value).toMatch(/250/);
    expect(hero?.label).toMatch(/family wealth/i);
    expect(hero?.subline).toMatch(/ready to assign/i);

    const metric = buildFamilyWealthLiveMomentMetric({
      hasPortfolio: true,
      hasHousehold: true,
      availableCash: 1250,
      totalAum: 250_000,
    });
    expect(metric).toMatch(/ready to assign/i);
  });

  it("uses household-only connected copy without investment language", () => {
    const hero = buildFamilyWealthLiveMomentHero(
      {
        hasPortfolio: false,
        hasHousehold: true,
        hasCashLinked: true,
        availableCash: null,
        totalAum: null,
      },
      undefined,
      "household",
    );
    expect(hero?.value).toMatch(/spending and cash/i);
    expect(hero?.value).not.toMatch(/invest/i);
  });

  it("marks pending on onboarding completion", () => {
    const { session } = installStorageMock();
    markFamilyWealthLiveMomentPending();
    expect(session.get("captain.family-wealth.live-moment.pending")).toBe("1");
    acknowledgeFamilyWealthLiveMoment();
    expect(session.has("captain.family-wealth.live-moment.pending")).toBe(
      false,
    );
    vi.unstubAllGlobals();
  });
});
