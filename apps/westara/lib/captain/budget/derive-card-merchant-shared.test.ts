import { describe, expect, it } from "vitest";
import {
  cleanPayeeDisplayName,
  deriveCardMerchant,
  extractCardMerchantFromRemittance,
  isCardPaymentProcessor,
  matchCardPaymentProcessor,
  toReadableMerchantCase,
} from "@/lib/captain/budget/derive-card-merchant-shared";

/** Synthetic VR Bank girocard slip (owner case shape; no real customer data). */
const DZ_GIROCARD_REMITTANCE =
  "Muster Salon/Musterstadt/DE/0 07.10.2026 / 08:12 OrtszeitECTL R0000001 40000001/000001/1/1001 REF 100001";

describe("isCardPaymentProcessor / matchCardPaymentProcessor", () => {
  it.each([
    ["DZ BANK AG", true],
    ["DZ Bank", true],
    ["Payone", true],
    ["PAYONE GmbH", true],
    ["Concardis", true],
    ["Nexi", true],
    ["Worldline", true],
    ["SumUp", true],
    ["SUMUP LIMITED", true],
    ["Adyen", true],
    ["Stripe Payments Europe", true],
    ["Wirecard", true],
    ["VR Payment", true],
    ["SG-VR Payment GmbH", true],
    ["Telecash", true],
    ["Fiserv", true],
    ["SIX Payment Services", true],
    ["REWE Markt GmbH", false],
    ["Nina Beispiel", false],
    ["Musterbank eG", false],
  ])("%s → %s", (name, expected) => {
    expect(isCardPaymentProcessor(name)).toBe(expected);
  });
});

describe("cleanPayeeDisplayName", () => {
  it.each([
    ["REWE", "REWE"],
    ["ROSSMANN", "Rossmann"],
    ["DM", "dm"],
    ["IKEA", "IKEA"],
    ["H&M", "H&M"],
    ["BMW AG", "BMW"],
    ["PAYPAL", "PayPal"],
    ["MUSTER SALON", "Muster Salon"],
    ["REWE MARKT GMBH", "REWE Markt"],
    ["ALDI SE + CO. KG", "ALDI"],
    ["MUSTER GMBH + CO. KG", "Muster"],
    ["NORDLICHT GMBH & CO. KG", "Nordlicht"],
    ["BACKSHOP E.K.", "Backshop"],
    ["BACKSHOP E. K.", "Backshop"],
    ["MUELLER AG", "Mueller"],
    ["NORDLICHT KG", "Nordlicht"],
    ["NORDLICHT SE", "Nordlicht"],
    ["EXAMPLE LTD", "Example"],
    ["EXAMPLE LTD.", "Example"],
    ["REWE 3301", "REWE"],
    ["REWE MARKT 3301 MUENCHEN", "REWE Markt Muenchen"],
    ["EDEKA MUENCHEN MUENCHEN", "EDEKA Muenchen"],
    ["ROSSMANN G", "Rossmann"],
    ["ROSSMANN GMBH 3301 BERLIN BERLIN G", "Rossmann Berlin"],
    ["IKEA DEUTSCHLAND GMBH", "IKEA Deutschland"],
    ["FRANKFURT AM FRANKFURT AM", "Frankfurt AM"],
    ["Netto Marken-Discount", "Netto Marken-Discount"],
    ["Weekly groceries", "Weekly groceries"],
    ["Lidl", "Lidl"],
    ["MUSTER 2024", "Muster 2024"],
    ["BETTERPLACE PID 0012", "Betterplace Pid 0012"],
    ["ABO 123456", "Abo 123456"],
    ["", ""],
    ["   ", ""],
    ["G", "G"],
  ])("%j → %j", (input, expected) => {
    expect(cleanPayeeDisplayName(input)).toBe(expected);
  });
});

describe("toReadableMerchantCase", () => {
  it("title-cases ALL-CAPS and keeps mixed case", () => {
    expect(toReadableMerchantCase("MUSTER SALON")).toBe("Muster Salon");
    expect(toReadableMerchantCase("Muster Salon")).toBe("Muster Salon");
    expect(toReadableMerchantCase("REWE")).toBe("REWE");
    expect(toReadableMerchantCase("ALDI SUED")).toBe("ALDI Sued");
  });
});

describe("extractCardMerchantFromRemittance", () => {
  it("cuts before city/country on a girocard slash slip", () => {
    expect(extractCardMerchantFromRemittance(DZ_GIROCARD_REMITTANCE)).toBe(
      "Muster Salon",
    );
  });

  it("handles Merchant//City", () => {
    expect(
      extractCardMerchantFromRemittance("DEEPEND//FRANKFURT AM/DE/O"),
    ).toBe("DEEPEND");
  });

  it("handles trailing slashes", () => {
    expect(extractCardMerchantFromRemittance("Cafe Nord///Berlin/DE/")).toBe(
      "Cafe Nord",
    );
  });
});

describe("deriveCardMerchant", () => {
  it.each([
    {
      name: "DZ BANK girocard → Muster Salon",
      counterpartyName: "DZ BANK AG",
      remittance: DZ_GIROCARD_REMITTANCE,
      expected: "Muster Salon",
    },
    {
      name: "dz bank lowercase legal form",
      counterpartyName: "dz bank ag",
      remittance: DZ_GIROCARD_REMITTANCE,
      expected: "Muster Salon",
    },
    {
      name: "ALL-CAPS merchant title-cased",
      counterpartyName: "DZ BANK AG",
      remittance:
        "CAFE SONNE/BERLIN/DE/0 01.01.2026 / 12:00 OrtszeitECTL R0001",
      expected: "Cafe Sonne",
    },
    {
      name: "SumUp *Cafe Name",
      counterpartyName: "SumUp *Cafe Name",
      remittance: null,
      expected: "Cafe Name",
    },
    {
      name: "DZ BANK with SUMUP .SHOP in Ustrd unwraps shop name",
      counterpartyName: "DZ BANK AG",
      remittance:
        "SUMUP .MUSTERCAFE/MAINZ/DE/0 19.12.2026 / 16:34 OrtszeitECTL M2TANCV3 50000001/000001/1/1001 REF 429146",
      expected: "Mustercafe",
    },
    {
      name: "DZ BANK with PAYPAL-.SHOP in Ustrd unwraps shop name",
      counterpartyName: "DZ BANK AG",
      remittance:
        "PAYPAL-.ESPRESSO BAR/FRANKFURT/DE/0 04.12.2026 / 09:33 OrtszeitCICC/FPIN 72269069 50000001/000001/1/1001 REF 874389",
      expected: "Espresso Bar",
    },
    {
      name: "SUMUP *REWE keeps brand casing",
      counterpartyName: "SUMUP *REWE",
      remittance: null,
      expected: "REWE",
    },
    {
      name: "Payone with slash slip",
      counterpartyName: "PAYONE GmbH",
      remittance: "Bäcker Nord/Hamburg/DE/1 02.02.2026 ECTL",
      expected: "Bäcker Nord",
    },
    {
      name: "Concardis Merchant//City",
      counterpartyName: "Concardis",
      remittance: "BOOKSHOP//KOELN/DE/O",
      expected: "Bookshop",
    },
    {
      name: "Worldline with ELV marker",
      counterpartyName: "Worldline",
      remittance: "Kiosk Süd/München/DE ELV 123",
      expected: "Kiosk Süd",
    },
    {
      name: "Nexi with Ortszeit",
      counterpartyName: "Nexi",
      remittance: "Friseur Max/Leipzig/DE 08:00 Ortszeit",
      expected: "Friseur Max",
    },
    {
      name: "Adyen slash pattern",
      counterpartyName: "Adyen",
      remittance: "Ticket Shop/Amsterdam/NL/0",
      expected: "Ticket Shop",
    },
    {
      name: "Stripe Payments Europe",
      counterpartyName: "Stripe Payments Europe",
      remittance: "Online Shop/Dublin/IE/1 ECTL",
      expected: "Online Shop",
    },
    {
      name: "VR Payment",
      counterpartyName: "VR Payment",
      remittance: "Tankstelle West/Köln/DE/0 OrtszeitECTL",
      expected: "Tankstelle West",
    },
    {
      name: "Telecash / Fiserv",
      counterpartyName: "Telecash",
      remittance: "Apotheke Am Ring/Bonn/DE/0 ECTL",
      expected: "Apotheke Am Ring",
    },
    {
      name: "SIX Payment Services",
      counterpartyName: "SIX Payment Services AG",
      remittance: "Café Bahnhof/Zürich/CH/0 ECTL",
      expected: "Café Bahnhof",
    },
    {
      name: "Merchant//City trailing slashes",
      counterpartyName: "DZ Bank",
      remittance: "Salon Mia///Musterstadt am/DE/0 ECTL",
      expected: "Salon Mia",
    },
    {
      name: "no-match: normal transfer to DZ BANK",
      counterpartyName: "DZ BANK AG",
      remittance: "Darlehensrate Konto 123456",
      expected: null,
    },
    {
      name: "no-match: REWE is not a processor",
      counterpartyName: "REWE Markt GmbH",
      remittance: "REWE SAGT DANKE. 40000001/Musterweg/Musterstadt/DE",
      expected: null,
    },
    {
      name: "no-match: person transfer",
      counterpartyName: "Nina Beispiel",
      remittance: "Miete Oktober",
      expected: null,
    },
    {
      name: "no-match: processor without remittance",
      counterpartyName: "DZ BANK AG",
      remittance: null,
      expected: null,
    },
    {
      name: "no-match: empty counterpart",
      counterpartyName: null,
      remittance: DZ_GIROCARD_REMITTANCE,
      expected: null,
    },
    {
      name: "Wirecard legacy",
      counterpartyName: "Wirecard Bank AG",
      remittance: "Shop Legacy/München/DE/0 ECTL",
      expected: "Shop Legacy",
    },
  ] as const)("$name", ({ counterpartyName, remittance, expected }) => {
    expect(deriveCardMerchant({ counterpartyName, remittance })).toBe(expected);
  });

  it("returns the matched processor label for hints", () => {
    expect(matchCardPaymentProcessor("DZ BANK AG")).toBe("DZ BANK AG");
    expect(matchCardPaymentProcessor("REWE")).toBeNull();
  });
});
