import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  defaultHouseholdNameFromEmail,
  HOUSEHOLD_NAME_DEFAULT_TEMPLATES,
  HOUSEHOLD_NAME_UNNAMED,
  isAutoWrittenHouseholdName,
  isUserSetHouseholdName,
  ONBOARDING_HOUSEHOLD_NAME_DEFAULTS,
  resolveHouseholdNameOnComplete,
  resolveOnboardingHouseholdNamePrefill,
  resolveOnboardingHouseholdNameToApply,
} from "@/lib/captain/core/household-name-shared";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

describe("defaultHouseholdNameFromEmail", () => {
  it("title-cases the local part", () => {
    expect(defaultHouseholdNameFromEmail("mario.rossi@example.com")).toBe(
      "Mario Rossi",
    );
    expect(defaultHouseholdNameFromEmail("anna_mueller@westara.io")).toBe(
      "Anna Mueller",
    );
  });

  it("falls back when email is missing", () => {
    expect(defaultHouseholdNameFromEmail(null)).toBe("Household");
    expect(defaultHouseholdNameFromEmail("")).toBe("Household");
    expect(defaultHouseholdNameFromEmail("@only.com")).toBe("Household");
  });
});

describe("resolveOnboardingHouseholdNamePrefill", () => {
  it("prefers the existing owned household name", () => {
    expect(
      resolveOnboardingHouseholdNamePrefill({
        existingOwnedName: "  Sample Household  ",
        defaultHouseholdName: "Personal Household",
      }),
    ).toBe("Sample Household");
  });

  it("falls back to the i18n default when no owned name", () => {
    expect(
      resolveOnboardingHouseholdNamePrefill({
        existingOwnedName: null,
        defaultHouseholdName: "Personal Household",
      }),
    ).toBe("Personal Household");
    expect(
      resolveOnboardingHouseholdNamePrefill({
        existingOwnedName: "   ",
        defaultHouseholdName: "Persönlicher Haushalt",
      }),
    ).toBe("Persönlicher Haushalt");
  });

  it("uses Household when both empty", () => {
    expect(
      resolveOnboardingHouseholdNamePrefill({
        existingOwnedName: "",
        defaultHouseholdName: "",
      }),
    ).toBe("Household");
  });
});

describe("resolveOnboardingHouseholdNameToApply", () => {
  it("uses the typed household name", () => {
    expect(
      resolveOnboardingHouseholdNameToApply({
        householdName: "  Familie Müller ",
        displayName: "Mario",
      }),
    ).toBe("Familie Müller");
  });

  it("uses the locale label when the field is empty", () => {
    expect(
      resolveOnboardingHouseholdNameToApply({
        householdName: "",
        displayName: "Mario",
      }),
    ).toBe("Household of Mario");
    expect(
      resolveOnboardingHouseholdNameToApply({
        householdName: "",
        displayName: "Mario",
        locale: "de",
      }),
    ).toBe("Haushalt von Mario");
  });

  it("falls back to the unnamed label when nothing is provided", () => {
    expect(
      resolveOnboardingHouseholdNameToApply({
        householdName: null,
        displayName: "  ",
      }),
    ).toBe("Household");
    expect(
      resolveOnboardingHouseholdNameToApply({
        householdName: null,
        displayName: "  ",
        locale: "de",
      }),
    ).toBe("Haushalt");
  });
});

describe("resolveHouseholdNameOnComplete", () => {
  it("applies an explicit name", () => {
    expect(
      resolveHouseholdNameOnComplete({
        householdName: " Familie Müller ",
        existingName: "Mario Rossi",
        ownsExisting: true,
        displayName: "Mario",
        locale: "de",
        email: "mario.rossi@example.com",
      }),
    ).toEqual({ applyName: "Familie Müller" });
  });

  it("keeps a name the captain already chose", () => {
    expect(
      resolveHouseholdNameOnComplete({
        householdName: "",
        existingName: "Familie Müller",
        ownsExisting: true,
        displayName: "Mario",
        locale: "de",
        email: "mario.rossi@example.com",
      }),
    ).toEqual({ applyName: null });
  });

  it("replaces a day-0 email label with the locale default", () => {
    expect(
      resolveHouseholdNameOnComplete({
        existingName: "Mario Rossi",
        ownsExisting: true,
        displayName: "Mario",
        locale: "de",
        email: "mario.rossi@example.com",
      }),
    ).toEqual({ applyName: "Haushalt von Mario" });
  });

  it("leaves a household the captain does not own", () => {
    expect(
      resolveHouseholdNameOnComplete({
        existingName: "Familie Müller",
        ownsExisting: false,
        displayName: "Ada",
        locale: "de",
      }),
    ).toEqual({ applyName: null });
  });
});

describe("isUserSetHouseholdName", () => {
  it("rejects auto defaults and accepts a name the captain chose", () => {
    const auto = [
      "",
      "Household",
      "Haushalt",
      "Personal Household",
      "Persönlicher Haushalt",
      "Bang's Household",
      "Bang’s Household",
      "Haushalt von Bang",
      "Household of my parents",
      "Mario Rossi",
    ];
    for (const householdName of auto) {
      expect(
        isAutoWrittenHouseholdName({
          householdName,
          suggestedHouseholdName: "Mario Rossi",
        }),
      ).toBe(true);
      expect(
        isUserSetHouseholdName({
          householdName,
          suggestedHouseholdName: "Mario Rossi",
        }),
      ).toBe(false);
    }
    for (const householdName of ["Familie Müller", "Max", "Done Household"]) {
      expect(
        isUserSetHouseholdName({
          householdName,
          suggestedHouseholdName: "Mario Rossi",
        }),
      ).toBe(true);
    }
  });

  it("keeps snippet templates and onboarding prefills in the auto set", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const snippets = join(here, "../../i18n/namespace-snippets");
    const messages = join(here, "../../../messages");
    for (const locale of CAPTAIN_LOCALES) {
      const snippet = JSON.parse(
        readFileSync(join(snippets, `family-wealth-${locale}.json`), "utf8"),
      ) as {
        familyWealth: {
          activationHouseholdNameDefault: string;
          activationHouseholdNameUnnamed: string;
        };
      };
      expect(snippet.familyWealth.activationHouseholdNameDefault).toBe(
        HOUSEHOLD_NAME_DEFAULT_TEMPLATES[locale],
      );
      expect(snippet.familyWealth.activationHouseholdNameUnnamed).toBe(
        HOUSEHOLD_NAME_UNNAMED[locale],
      );
      const message = JSON.parse(
        readFileSync(join(messages, `${locale}.json`), "utf8"),
      ) as { onboarding: { defaults: { householdName: string } } };
      expect(ONBOARDING_HOUSEHOLD_NAME_DEFAULTS).toContain(
        message.onboarding.defaults.householdName,
      );
    }
  });
});
