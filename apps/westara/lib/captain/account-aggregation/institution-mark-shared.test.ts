import { describe, expect, it } from "vitest";

import {
  canonicalInstitutionLogo,
  isRevolutInstitutionName,
  REVOLUT_INSTITUTION_MARK_HREF,
} from "@/lib/captain/account-aggregation/institution-mark-shared";

describe("isRevolutInstitutionName", () => {
  it("matches the brand and German branch names", () => {
    expect(isRevolutInstitutionName("Revolut")).toBe(true);
    expect(
      isRevolutInstitutionName("Revolut Bank, Zweigniederlassung Deutschland"),
    ).toBe(true);
    expect(isRevolutInstitutionName("N26")).toBe(false);
  });
});

describe("canonicalInstitutionLogo", () => {
  it("uses the square R for finAPI wordmark and icon URLs", () => {
    expect(
      canonicalInstitutionLogo(
        "https://cdn.finapi.io/assets/images/banks-2024.18.1/logos/REVOLUT/default.svg",
      ),
    ).toBe(REVOLUT_INSTITUTION_MARK_HREF);
    expect(
      canonicalInstitutionLogo(
        "https://cdn.finapi.io/assets/images/banks-2024.18.1/icons/REVOLUT/default.png",
      ),
    ).toBe(REVOLUT_INSTITUTION_MARK_HREF);
  });

  it("uses the square R when only the catalog name is Revolut", () => {
    expect(
      canonicalInstitutionLogo(
        "https://cdn.finapi.io/banks/other.svg",
        "Revolut",
      ),
    ).toBe(REVOLUT_INSTITUTION_MARK_HREF);
  });

  it("leaves other banks alone", () => {
    expect(
      canonicalInstitutionLogo("https://cdn.finapi.io/banks/vr.png", "VR Bank"),
    ).toBe("https://cdn.finapi.io/banks/vr.png");
  });
});
