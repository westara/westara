import { describe, expect, it } from "vitest";

import {
  buildStarterAccountDefs,
  DEFAULT_STARTER_SHELL_PRESET,
  normalizeStarterCurrency,
  normalizeStarterLocale,
  normalizeStarterShellPreset,
  resolveStarterSeedIdByName,
  STARTER_ACCOUNT_NAMES_DE,
  STARTER_ACCOUNT_NAMES_EN,
  STARTER_ACCOUNT_SHELLS,
  starterAccountName,
  starterAccountsToCreate,
  starterSeedIdsForPolicy,
  starterShellIsPresent,
  withStarterAccountNameSuffix,
} from "@/lib/onboarding/starter-accounts-shared";

describe("starter-accounts-shared", () => {
  it("seeds the multi-account role pack (cash×4, broker×2, btc×2)", () => {
    const types = STARTER_ACCOUNT_SHELLS.map((row) => row.accountType);
    expect(types.filter((t) => t === "bank_cash")).toHaveLength(4);
    expect(types.filter((t) => t === "bank_portfolio")).toHaveLength(2);
    expect(types.filter((t) => t === "btc_wallet")).toHaveLength(1);
    expect(types.filter((t) => t === "btc_exchange")).toHaveLength(1);
    expect(types).not.toContain("other");
    expect(STARTER_ACCOUNT_SHELLS.map((row) => row.seedId)).toEqual([
      "giro",
      "giro_2",
      "savings",
      "credit_card",
      "broker",
      "broker_2",
      "btc_wallet",
      "btc_exchange",
    ]);
  });

  it("localizes default names for EN and DE by seed", () => {
    expect(starterAccountName("giro", "en")).toBe("Checking (starter)");
    expect(starterAccountName("giro", "de")).toBe("Giro (Start)");
    expect(starterAccountName("giro_2", "de")).toBe("Giro 2 (Start)");
    expect(starterAccountName("savings", "de")).toBe("Sparen (Start)");
    expect(starterAccountName("credit_card", "de")).toBe("Kreditkarte (Start)");
    expect(starterAccountName("broker", "de")).toBe("Depot (Start)");
    expect(starterAccountName("broker_2", "en")).toBe("Broker 2 (starter)");
    expect(starterAccountName("btc_exchange", "de")).toBe("BTC-Börse (Start)");
    expect(normalizeStarterLocale("de")).toBe("de");
    expect(normalizeStarterLocale("de-DE")).toBe("de");
    expect(normalizeStarterLocale("fr")).toBe("fr");
    expect(normalizeStarterLocale("it")).toBe("it");
    expect(normalizeStarterLocale("pt")).toBe("pt");
    expect(normalizeStarterLocale("nl")).toBe("nl");
    expect(normalizeStarterLocale("da")).toBe("da");
    expect(normalizeStarterLocale("pl")).toBe("pl");
    expect(normalizeStarterLocale("sv")).toBe("en");
  });

  it("builds localized defs in catalog order", () => {
    expect(buildStarterAccountDefs("de").map((row) => row.name)).toEqual([
      "Giro (Start)",
      "Giro 2 (Start)",
      "Sparen (Start)",
      "Kreditkarte (Start)",
      "Depot (Start)",
      "Depot 2 (Start)",
      "BTC-Wallet (Start)",
      "BTC-Börse (Start)",
    ]);
    expect(buildStarterAccountDefs("en").map((row) => row.name)).toEqual(
      Object.values(STARTER_ACCOUNT_NAMES_EN).map((name) =>
        withStarterAccountNameSuffix(name, "en"),
      ),
    );
  });

  it("creates all shells when the tenant has no accounts", () => {
    expect(starterAccountsToCreate([])).toHaveLength(
      STARTER_ACCOUNT_SHELLS.length,
    );
  });

  it("skips only seed slots covered by default or legacy names", () => {
    const remaining = starterAccountsToCreate([
      { name: "Giro", accountType: "bank_cash" },
      { name: "Trade Republic", accountType: "bank_portfolio" },
      { name: "Bargeldreserve", accountType: "bank_cash" },
    ]);
    // Giro present (and Bargeldreserve = legacy giro — same seed, still present).
    // Custom "Trade Republic" does not cover broker seed.
    expect(remaining.map((row) => row.seedId)).toEqual([
      "giro_2",
      "savings",
      "credit_card",
      "broker",
      "broker_2",
      "btc_wallet",
      "btc_exchange",
    ]);
  });

  it("treats EN, DE, and EL defaults as the same seed", () => {
    expect(starterShellIsPresent("broker", [{ name: "Main Broker" }])).toBe(
      true,
    );
    expect(starterShellIsPresent("broker", [{ name: "Hauptbroker" }])).toBe(
      true,
    );
    expect(starterShellIsPresent("broker", [{ name: "Depot" }])).toBe(true);
    expect(starterShellIsPresent("broker", [{ name: "Broker" }])).toBe(true);
    expect(starterShellIsPresent("broker", [{ name: "Χρηματιστής" }])).toBe(
      true,
    );
    expect(starterShellIsPresent("broker_2", [{ name: "Depot" }])).toBe(false);
    expect(starterShellIsPresent("giro", [{ name: "Giro (Start)" }])).toBe(
      true,
    );
    expect(
      starterShellIsPresent("giro", [{ name: "Checking (starter)" }]),
    ).toBe(true);
    expect(resolveStarterSeedIdByName("Kreditkarte")).toBe("credit_card");
    expect(resolveStarterSeedIdByName("Checking 2")).toBe("giro_2");
    expect(resolveStarterSeedIdByName("Giro (Start)")).toBe("giro");
  });

  it("is a no-op when every seed default is present", () => {
    expect(
      starterAccountsToCreate(
        buildStarterAccountDefs("en").map((row) => ({
          name: row.name,
          accountType: row.accountType,
        })),
      ),
    ).toEqual([]);
    expect(
      starterAccountsToCreate(
        buildStarterAccountDefs("de").map((row) => ({
          name: row.name,
          accountType: row.accountType,
        })),
        "en",
      ),
    ).toEqual([]);
  });

  it("exposes DE name table for docs/parity", () => {
    expect(STARTER_ACCOUNT_NAMES_DE.savings).toBe("Sparen");
    expect(STARTER_ACCOUNT_NAMES_DE.credit_card).toBe("Kreditkarte");
  });

  it("normalizes starter currency codes", () => {
    expect(normalizeStarterCurrency("eur")).toBe("EUR");
    expect(normalizeStarterCurrency(" USD ")).toBe("USD");
    expect(normalizeStarterCurrency("")).toBe("EUR");
    expect(normalizeStarterCurrency("EURO")).toBe("EUR");
    expect(normalizeStarterCurrency(null)).toBe("EUR");
  });

  it("defaults unknown Ops presets to off", () => {
    expect(DEFAULT_STARTER_SHELL_PRESET).toBe("off");
    expect(normalizeStarterShellPreset("role_pack")).toBe("role_pack");
    expect(normalizeStarterShellPreset("minimal")).toBe("minimal");
    expect(normalizeStarterShellPreset("off")).toBe("off");
    expect(normalizeStarterShellPreset("demo")).toBe("off");
    expect(normalizeStarterShellPreset(null)).toBe("off");
  });

  it("returns no seeds when the preset is off", () => {
    expect(
      starterSeedIdsForPolicy({
        preset: "off",
        matchFocus: true,
        focus: "unified",
      }),
    ).toEqual([]);
    expect(
      starterSeedIdsForPolicy({
        preset: "off",
        matchFocus: false,
        focus: "household",
      }),
    ).toEqual([]);
  });

  it("trims minimal and role-pack seeds by captain focus", () => {
    expect(
      starterSeedIdsForPolicy({
        preset: "minimal",
        matchFocus: false,
        focus: "household",
      }),
    ).toEqual(["giro", "broker"]);
    expect(
      starterSeedIdsForPolicy({
        preset: "minimal",
        matchFocus: true,
        focus: "household",
      }),
    ).toEqual(["giro"]);
    expect(
      starterSeedIdsForPolicy({
        preset: "minimal",
        matchFocus: true,
        focus: "portfolio",
      }),
    ).toEqual(["broker"]);
    expect(
      starterSeedIdsForPolicy({
        preset: "role_pack",
        matchFocus: true,
        focus: "household",
      }),
    ).toEqual(["giro", "giro_2", "savings", "credit_card"]);
    expect(
      starterSeedIdsForPolicy({
        preset: "role_pack",
        matchFocus: true,
        focus: "portfolio",
      }),
    ).toEqual(["broker", "broker_2", "btc_wallet", "btc_exchange"]);
    expect(
      starterSeedIdsForPolicy({
        preset: "role_pack",
        matchFocus: true,
        focus: "unified",
      }),
    ).toEqual(STARTER_ACCOUNT_SHELLS.map((row) => row.seedId));
  });

  it("creates only the plan's seed ids", () => {
    expect(starterAccountsToCreate([], "en", [])).toEqual([]);
    expect(
      starterAccountsToCreate([], "en", ["giro", "broker"]).map(
        (row) => row.seedId,
      ),
    ).toEqual(["giro", "broker"]);
    expect(
      starterAccountsToCreate(
        [{ name: "Checking (starter)", accountType: "bank_cash" }],
        "en",
        ["giro", "broker"],
      ).map((row) => row.seedId),
    ).toEqual(["broker"]);
  });
});
