import { describe, expect, it } from "vitest";
import {
  DEFAULT_ILLIQUID_ENABLED,
  filterIlliquidNavGroups,
  illiquidModuleAllowsContribution,
  normalizeIlliquidEnabled,
  resolveIlliquidModuleEnabled,
  shouldEnableIlliquidOnFocusChange,
} from "@/lib/captain/core/illiquid-preference-shared";

describe("normalizeIlliquidEnabled", () => {
  it("defaults false for missing / invalid", () => {
    expect(DEFAULT_ILLIQUID_ENABLED).toBe(false);
    expect(normalizeIlliquidEnabled(undefined)).toBe(false);
    expect(normalizeIlliquidEnabled(null)).toBe(false);
    expect(normalizeIlliquidEnabled(false)).toBe(false);
  });

  it("accepts true only", () => {
    expect(normalizeIlliquidEnabled(true)).toBe(true);
  });
});

describe("shouldEnableIlliquidOnFocusChange", () => {
  it("turns Sachwerte on when a captain enters Vermögen", () => {
    expect(
      shouldEnableIlliquidOnFocusChange({
        nextFocus: "portfolio",
        previousFocus: "unified",
      }),
    ).toBe(true);
    expect(
      shouldEnableIlliquidOnFocusChange({
        nextFocus: "portfolio",
        previousFocus: "household",
      }),
    ).toBe(true);
    expect(
      shouldEnableIlliquidOnFocusChange({
        nextFocus: "portfolio",
        previousFocus: null,
      }),
    ).toBe(true);
  });

  it("leaves an explicit off alone while the captain stays on Vermögen", () => {
    expect(
      shouldEnableIlliquidOnFocusChange({
        nextFocus: "portfolio",
        previousFocus: "portfolio",
      }),
    ).toBe(false);
  });

  it("does not turn Sachwerte on for Haushalt or Alles", () => {
    expect(
      shouldEnableIlliquidOnFocusChange({
        nextFocus: "household",
        previousFocus: "unified",
      }),
    ).toBe(false);
    expect(
      shouldEnableIlliquidOnFocusChange({
        nextFocus: "unified",
        previousFocus: null,
      }),
    ).toBe(false);
  });
});

describe("illiquidModuleAllowsContribution", () => {
  it("short-circuits totals when off", () => {
    expect(illiquidModuleAllowsContribution(false)).toBe(false);
    expect(illiquidModuleAllowsContribution(true)).toBe(true);
  });
});

describe("filterIlliquidNavGroups", () => {
  const groups = [
    {
      items: [
        { href: "/budget" },
        { href: "/budget/contracts" },
        { href: "/accounts?view=illiquid" },
      ],
    },
  ];

  it("hides the Portfolio item when off", () => {
    expect(filterIlliquidNavGroups(groups, false)[0]?.items).toEqual([
      { href: "/budget" },
      { href: "/budget/contracts" },
    ]);
  });

  it("keeps the Portfolio item when on", () => {
    expect(filterIlliquidNavGroups(groups, true)).toEqual(groups);
  });
});

describe("resolveIlliquidModuleEnabled", () => {
  it("is ON by default on entitled paid plans (Solo, Family, trial)", () => {
    expect(resolveIlliquidModuleEnabled({ entitled: true })).toBe(true);
    expect(
      resolveIlliquidModuleEnabled({ entitled: true, preference: null }),
    ).toBe(true);
    expect(
      resolveIlliquidModuleEnabled({ entitled: true, preference: true }),
    ).toBe(true);
  });

  it("respects an explicit opt-out preference on entitled plans", () => {
    expect(
      resolveIlliquidModuleEnabled({ entitled: true, preference: false }),
    ).toBe(false);
  });

  it("forces OFF on Free and self-host even when a stored preference is true (downgrade keeps data)", () => {
    expect(
      resolveIlliquidModuleEnabled({ entitled: false, preference: true }),
    ).toBe(false);
    expect(
      resolveIlliquidModuleEnabled({ entitled: false, preference: null }),
    ).toBe(false);
  });
});
