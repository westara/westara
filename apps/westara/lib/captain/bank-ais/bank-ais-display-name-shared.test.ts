import { describe, expect, it } from "vitest";

import { bankAisDisplayBankName } from "@/lib/captain/bank-ais/bank-ais-display-name-shared";

describe("bankAisDisplayBankName", () => {
  it("keeps a short brand and parks the legal clause", () => {
    expect(
      bankAisDisplayBankName("Revolut Bank, Zweigniederlassung Deutschland"),
    ).toEqual({
      short: "Revolut Bank",
      legal: "Revolut Bank, Zweigniederlassung Deutschland",
    });
    expect(bankAisDisplayBankName("Revolut")).toEqual({
      short: "Revolut",
      legal: null,
    });
    expect(bankAisDisplayBankName("  ")).toEqual({ short: "", legal: null });
  });

  it("strips legal-form suffixes when there is no comma", () => {
    expect(bankAisDisplayBankName("Deutsche Bank AG")).toEqual({
      short: "Deutsche Bank",
      legal: "Deutsche Bank AG",
    });
    expect(bankAisDisplayBankName("VR Bank Südliche Weinstraße eG")).toEqual({
      short: "VR Bank Südliche Weinstraße",
      legal: "VR Bank Südliche Weinstraße eG",
    });
    expect(bankAisDisplayBankName("N26 Bank GmbH")).toEqual({
      short: "N26 Bank",
      legal: "N26 Bank GmbH",
    });
  });
});
