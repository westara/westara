import { describe, expect, it } from "vitest";

import {
  accountKnownBank,
  knownBankOfFileFormat,
} from "@/lib/captain/accounts/account-bank-name-shared";

describe("accountKnownBank", () => {
  it.each([
    ["DKB Girokonto", "dkb"],
    ["ING", "ing"],
    ["ING-DiBa Extra", "ing"],
    ["Kreissparkasse Musterstadt", "sparkasse"],
    ["VR Bank Giro", "volksbank"],
    ["N26 Main", "n26"],
  ])("reads %s", (name, bank) => {
    expect(accountKnownBank({ name })).toBe(bank);
  });

  it("does not find a bank inside other words", () => {
    for (const name of ["Banking", "Haushalt", "Otherwise", "Girokonto", ""]) {
      expect(accountKnownBank({ name })).toBeNull();
    }
  });

  it("does not choose between two banks", () => {
    expect(
      accountKnownBank({ name: "Sparkasse", institutionName: "DKB" }),
    ).toBeNull();
  });
});

describe("knownBankOfFileFormat", () => {
  it("knows a bank's own layout, not a shared one", () => {
    expect(knownBankOfFileFormat("dkb")).toBe("dkb");
    expect(knownBankOfFileFormat("generic")).toBeNull();
    expect(knownBankOfFileFormat("camt053")).toBeNull();
    expect(knownBankOfFileFormat(null)).toBeNull();
  });
});
