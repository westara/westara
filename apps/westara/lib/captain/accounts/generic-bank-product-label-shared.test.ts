import { describe, expect, it } from "vitest";

import { localizedGenericBankProductName } from "@/lib/captain/accounts/generic-bank-product-label-shared";

describe("localizedGenericBankProductName", () => {
  it("shows English kinds for generic German product titles", () => {
    expect(localizedGenericBankProductName("Kontokorrent", "en")).toBe(
      "Checking",
    );
    expect(localizedGenericBankProductName("Girokonto", "en")).toBe("Checking");
    expect(localizedGenericBankProductName("Tagesgeld", "en")).toBe("Savings");
    expect(localizedGenericBankProductName("Kreditkartenkonto", "en")).toBe(
      "Card",
    );
    expect(localizedGenericBankProductName("Wertpapierdepot", "en")).toBe(
      "Depot",
    );
    expect(localizedGenericBankProductName("Kontokorrent · 0043", "en")).toBe(
      "Checking · 0043",
    );
  });

  it("keeps the bank's word in German and leaves specific names alone", () => {
    expect(localizedGenericBankProductName("Kontokorrent", "de")).toBe(
      "Kontokorrent",
    );
    expect(localizedGenericBankProductName("Kontokorrent Beispiel", "en")).toBe(
      "Kontokorrent Beispiel",
    );
    expect(localizedGenericBankProductName("Musterbank · Depot", "en")).toBe(
      "Musterbank · Depot",
    );
  });
});
