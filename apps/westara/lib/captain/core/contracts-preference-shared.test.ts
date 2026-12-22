import { describe, expect, it } from "vitest";

import {
  CONTRACTS_NAV_HREF,
  DEFAULT_CONTRACTS_ENABLED,
  filterContractsNavGroups,
  normalizeContractsEnabled,
  resolveContractsModuleEnabled,
  resolveContractsNavEnabled,
} from "@/lib/captain/core/contracts-preference-shared";

describe("normalizeContractsEnabled", () => {
  it("defaults false", () => {
    expect(DEFAULT_CONTRACTS_ENABLED).toBe(false);
    expect(normalizeContractsEnabled(undefined)).toBe(false);
    expect(normalizeContractsEnabled(null)).toBe(false);
    expect(normalizeContractsEnabled(true)).toBe(true);
  });
});

describe("resolveContractsModuleEnabled", () => {
  it("is on for Household and All when the tarif includes contracts", () => {
    expect(
      resolveContractsModuleEnabled({ focus: "household", entitled: true }),
    ).toBe(true);
    expect(
      resolveContractsModuleEnabled({ focus: "unified", entitled: true }),
    ).toBe(true);
  });

  it("stays off for Portfolio and for a tarif without contracts", () => {
    expect(
      resolveContractsModuleEnabled({ focus: "portfolio", entitled: true }),
    ).toBe(false);
    expect(
      resolveContractsModuleEnabled({ focus: "household", entitled: false }),
    ).toBe(false);
    expect(
      resolveContractsModuleEnabled({ focus: "unified", entitled: false }),
    ).toBe(false);
  });
});

describe("resolveContractsNavEnabled", () => {
  it("follows a loaded tarif over a stale server flag", () => {
    expect(
      resolveContractsNavEnabled({
        focus: "unified",
        entitled: true,
        serverEnabled: false,
      }),
    ).toBe(true);
    expect(
      resolveContractsNavEnabled({
        focus: "household",
        entitled: true,
        serverEnabled: false,
      }),
    ).toBe(true);
    expect(
      resolveContractsNavEnabled({
        focus: "household",
        entitled: false,
        serverEnabled: true,
      }),
    ).toBe(false);
  });

  it("keeps the server flag until entitlements load, and Wealth stays off", () => {
    expect(
      resolveContractsNavEnabled({
        focus: "unified",
        entitled: null,
        serverEnabled: true,
      }),
    ).toBe(true);
    expect(
      resolveContractsNavEnabled({
        focus: "unified",
        entitled: null,
        serverEnabled: false,
      }),
    ).toBe(false);
    expect(
      resolveContractsNavEnabled({
        focus: "portfolio",
        entitled: true,
        serverEnabled: true,
      }),
    ).toBe(false);
    expect(
      resolveContractsNavEnabled({
        focus: "portfolio",
        entitled: null,
        serverEnabled: true,
      }),
    ).toBe(false);
  });
});

describe("filterContractsNavGroups", () => {
  const groups = [
    {
      items: [
        { href: "/budget" },
        { href: CONTRACTS_NAV_HREF },
        { href: "/budget/spend" },
      ],
    },
  ];

  it("hides the item when off", () => {
    expect(filterContractsNavGroups(groups, false)[0]?.items).toEqual([
      { href: "/budget" },
      { href: "/budget/spend" },
    ]);
  });

  it("keeps the item when on", () => {
    expect(filterContractsNavGroups(groups, true)).toEqual(groups);
  });
});
