import { describe, expect, it } from "vitest";

import type { MarketingLegalOperator } from "./legal-content-shared";
import {
  fillLegalTemplate,
  marketingLegalProviderLine,
} from "./legal-locale-fill";

/** Synthetic operator. The real names stay in the allowlisted legal defaults. */
const op: MarketingLegalOperator = {
  serviceName: "Westara",
  operatorName: "Example Partners GbR",
  legalForm: "GbR",
  partners: ["Ada Example", "Ben Example"],
  addressLines: ["Example Street 1", "10115 Berlin", "Deutschland"],
  email: "legal@westara.io",
  phone: null,
  vatId: null,
  jurisdiction: "Recht der Bundesrepublik Deutschland",
  policyVersion: "2026-09-14",
};

describe("fillLegalTemplate", () => {
  it("drops a phone line when no public number is set", () => {
    const template =
      "Email: {{email}}\nPhone: {{phone}}\n\nPartners: {{partners}}.";
    expect(fillLegalTemplate(template, op, null)).toBe(
      "Email: legal@westara.io\n\nPartners: Ada Example, Ben Example.",
    );
  });

  it("keeps a localized phone line when a number is set", () => {
    expect(fillLegalTemplate("Telefon: {{phone}}", op, "+49 69 123456")).toBe(
      "Telefon: +49 69 123456",
    );
  });

  it("joins partners and both address forms", () => {
    expect(
      fillLegalTemplate("{{addressLines}}\n{{addressComma}}", op, null),
    ).toBe(
      "Example Street 1\n10115 Berlin\nDeutschland\nExample Street 1, 10115 Berlin, Deutschland",
    );
    expect(fillLegalTemplate("{{operatorName}} {{legalForm}}", op, null)).toBe(
      "Example Partners GbR GbR",
    );
  });

  it("builds the provider line with Marco-style partner order and no country", () => {
    expect(marketingLegalProviderLine(op)).toBe(
      "Example Partners GbR, Inhaber Ada Example und Ben Example, Example Street 1, 10115 Berlin",
    );
    expect(
      fillLegalTemplate("{{providerLine}}\nLand: {{addressCountry}}", op, null),
    ).toBe(
      "Example Partners GbR, Inhaber Ada Example und Ben Example, Example Street 1, 10115 Berlin\nLand: Deutschland",
    );
  });

  it("fills jurisdiction, policy version, and vat", () => {
    const withVat = { ...op, vatId: "DE123456789" };
    expect(
      fillLegalTemplate(
        "{{jurisdiction}} {{policyVersion}} {{vat}}",
        withVat,
        null,
      ),
    ).toBe("Recht der Bundesrepublik Deutschland 2026-09-14 DE123456789");
  });
});
