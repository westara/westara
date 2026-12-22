import { describe, expect, it } from "vitest";

import {
  canonicalMerchantDomain,
  isMerchantLogoHostname,
  merchantLogoBookingQuery,
  merchantLogoBrandQuery,
  merchantLogoPhraseHaystack,
  merchantLogoPinText,
  merchantLogoPlannedMatch,
  merchantLogoResolveInput,
  merchantLogoSearchAccepts,
  merchantLogoShouldResolve,
  merchantLogoSwappedName,
  merchantLogoTransactionQuery,
} from "@/lib/captain/merchants/merchant-logo-query-shared";

describe("merchantLogoTransactionQuery", () => {
  it("keeps a company, a city, and a printed domain", () => {
    expect(merchantLogoResolveInput("tegut")).toBe("tegut");
    expect(merchantLogoResolveInput("xAI")).toBe("xai");
    expect(merchantLogoResolveInput("Lime")).toBe("lime");
    expect(merchantLogoResolveInput("MAINOVA AG")).toBe("mainova ag");
    expect(merchantLogoResolveInput("lvm versicherungen")).toBe(
      "lvm versicherungen",
    );
    expect(merchantLogoResolveInput("World Vision e.V.")).toBe(
      "world vision ev",
    );
    expect(merchantLogoResolveInput("World Vision Deutschland e.V.")).toBe(
      "world vision deutschland ev",
    );
    expect(merchantLogoResolveInput("JET TANKSTELLE FRANKFURT")).toBe(
      "jet tankstelle frankfurt",
    );
    expect(merchantLogoResolveInput("Kauf bei kleinanzeigen.de")).toBe(
      "kleinanzeigen.de",
    );
    expect(merchantLogoResolveInput("PayPal Europe")).toBeNull();
    expect(merchantLogoResolveInput("TEGUT FILIALE 3301 FRANKFURT")).toBeNull();
    expect(merchantLogoBookingQuery("TEGUT FILIALE 3301 FRANKFURT")).toEqual({
      kind: "text",
      descriptor: "tegut frankfurt",
      country: null,
    });
    expect(merchantLogoBookingQuery("PayPal Europe")).toEqual({
      kind: "text",
      descriptor: "paypal europe",
      country: null,
    });
  });

  it("does not send a person, a bare token, or a tax line", () => {
    expect(merchantLogoResolveInput("Anna Schmidt")).toBeNull();
    expect(
      merchantLogoResolveInput("Anna Schmidt\nRent SecureGo plus"),
    ).toBeNull();
    expect(merchantLogoResolveInput("Müller")).toBeNull();
    expect(merchantLogoResolveInput("Andrew")).toBeNull();
    expect(merchantLogoResolveInput("DB")).toBeNull();
    expect(merchantLogoResolveInput("CO2 Steuer")).toBeNull();
    expect(merchantLogoResolveInput("")).toBeNull();
    expect(merchantLogoResolveInput(null)).toBeNull();
  });

  it("drops the legal form and still accepts the company on a second pass", () => {
    expect(merchantLogoResolveInput("Mainova Service GmbH")).toBe(
      "mainova service gmbh",
    );
    expect(merchantLogoResolveInput("mainova service gmbh")).toBe(
      "mainova service gmbh",
    );
    expect(merchantLogoResolveInput("Robert Bosch GmbH")).toBe(
      "robert bosch gmbh",
    );
    expect(merchantLogoResolveInput("robert bosch gmbh")).toBe(
      "robert bosch gmbh",
    );
    expect(merchantLogoResolveInput("MAINOVA AG")).toBe("mainova ag");
    expect(merchantLogoResolveInput("TEGUT FILIALE 3301 FRANKFURT")).toBeNull();
    expect(merchantLogoResolveInput("tegut")).toBe("tegut");
    expect(merchantLogoResolveInput("Anna Schmidt")).toBeNull();
    expect(
      merchantLogoResolveInput("Anna Schmidt\nRent SecureGo plus"),
    ).toBeNull();
    expect(
      merchantLogoResolveInput(`Mainova Service GmbH ${"note ".repeat(40)}`),
    ).toBe("mainova service gmbh");
  });

  it("names a foreign merchant and the country on the card line", () => {
    expect(
      merchantLogoTransactionQuery(
        "MUSTER HOTEL - LOBI ME KOTOR EUR 2,80 1,00% AUSLANDSUMS. 0,03Umsatz vom 12.08.2026 Visa Hauptkarte",
      ),
    ).toEqual({
      kind: "text",
      descriptor: "muster hotel lobi",
      country: "ME",
    });
    expect(
      merchantLogoTransactionQuery(
        "Vercel\nUS COVINA USD 0,82 KURS: 1,123288 1,00% AUSLANDSUMS. 0,01 Umsatz vom 22.10.2026 Visa Hauptkarte",
      ),
    ).toEqual({ kind: "text", descriptor: "vercel", country: "US" });
    expect(
      merchantLogoTransactionQuery(
        "US COVINA USD 0,82 KURS: 1,123288 1,00% AUSLANDSUMS. 0,01 Umsatz vom 22.10.2026 Visa Hauptkarte",
      ),
    ).toBeNull();
    expect(
      merchantLogoTransactionQuery(
        "GROK XAI US WWW.GROK.COM USD 5,00 KURS: 1,152074 1,00% AUSLANDSUMS",
      ),
    ).toEqual({
      kind: "domain",
      domain: "grok.com",
      country: "US",
    });
    expect(merchantLogoTransactionQuery("STARBUCKS LONDON GB")).toBeNull();
    expect(merchantLogoTransactionQuery("STARBUCKS NEW YORK US")).toBeNull();
    expect(merchantLogoBookingQuery("STARBUCKS LONDON GB")).toEqual({
      kind: "text",
      descriptor: "starbucks london gb",
      country: "GB",
    });
    expect(
      merchantLogoTransactionQuery("PAYPAL *NETFLIX.COM LONDON UK"),
    ).toEqual({
      kind: "domain",
      domain: "netflix.com",
      country: "GB",
    });
    expect(merchantLogoTransactionQuery("SHAKE SHACK")).toBeNull();
    expect(merchantLogoBookingQuery("SHAKE SHACK")).toEqual({
      kind: "text",
      descriptor: "shake shack",
      country: null,
    });
    expect(
      merchantLogoTransactionQuery(
        "Kfc\nKFC 658/FRANKFURT/DE 06.10.2026 um 16:15",
      ),
    ).toEqual({ kind: "text", descriptor: "kfc", country: "DE" });
    expect(
      merchantLogoTransactionQuery(
        "US NEON.TECH USD 37,59 KURS: 1,132229 1,00% AUSLANDSUMS",
      ),
    ).toEqual({ kind: "domain", domain: "neon.tech", country: "US" });
    expect(
      merchantLogoTransactionQuery(
        "DE FRANKFURT EUR 0,99 Umsatz vom 03.10.2026 Lime Prime Unp3",
      ),
    ).toBeNull();
    expect(
      merchantLogoPhraseHaystack(
        "DE FRANKFURT EUR 0,99 Umsatz vom 03.10.2026 Lime Prime Unp3",
      ),
    ).toBe("lime prime");
    expect(merchantLogoTransactionQuery("DocMorris")).toEqual({
      kind: "text",
      descriptor: "docmorris",
      country: null,
    });
    expect(merchantLogoBrandQuery("kfc")).toBe("kfc");
    expect(merchantLogoBrandQuery("lime prime")).toBe("lime prime");
    expect(merchantLogoBrandQuery("docmorris")).toBe("docmorris");
    expect(merchantLogoBrandQuery("muster hotel lobi me kotor")).toBeNull();
    expect(merchantLogoSearchAccepts("kfc", "KFC")).toBe(true);
    expect(merchantLogoSearchAccepts("lime prime", "Lime")).toBe(true);
    expect(merchantLogoSearchAccepts("doc morris", "DocMorris")).toBe(true);
    expect(merchantLogoSearchAccepts("spar", "Sparkasse")).toBe(false);
    expect(merchantLogoTransactionQuery("Cafe de Paris")).toBeNull();
    expect(merchantLogoBookingQuery("Cafe de Paris")).toEqual({
      kind: "text",
      descriptor: "cafe de paris",
      country: null,
    });
    expect(merchantLogoTransactionQuery("MAINOVA AG")).toEqual({
      kind: "text",
      descriptor: "mainova ag",
      country: null,
    });
    expect(merchantLogoTransactionQuery("NORMA SAGT DANKE")).toEqual({
      kind: "text",
      descriptor: "norma",
      country: null,
    });
    expect(merchantLogoTransactionQuery("NORMA FIL. 88 SAGT DANKE")).toEqual({
      kind: "text",
      descriptor: "norma",
      country: null,
    });
    expect(merchantLogoBrandQuery("norma")).toBe("norma");
    const abroad = merchantLogoTransactionQuery("JET TANKSTELLE FRANKFURT");
    expect(
      abroad && abroad.kind === "text"
        ? merchantLogoTransactionQuery(abroad.descriptor)
        : null,
    ).toEqual(abroad);
  });

  it("posts a shop for a pin and keeps a person and a TAN line local", () => {
    expect(merchantLogoPinText("REWE MARKT\nSecureGo plus")).toBe("REWE MARKT");
    expect(merchantLogoPinText("Mustermann Friederike\nSecureGo plus")).toBe(
      "Mustermann Friederike",
    );
    expect(merchantLogoPinText("PAYPAL *NETFLIX.COM\norder")).toBe(
      "NETFLIX.COM",
    );
    expect(merchantLogoPinText("Kartenzahlung\nREWE MARKT")).toBe("REWE MARKT");
    expect(merchantLogoPinText("REWE SAGT DANKE\nextra")).toBe(
      "REWE SAGT DANKE",
    );
    expect(
      merchantLogoPhraseHaystack("Mustermann Friederike\nSecureGo plus"),
    ).toBe("mustermann friederike");
    expect(merchantLogoPhraseHaystack("REWE MARKT\nSecureGo plus")).toBe(
      "rewe markt",
    );
    expect(
      merchantLogoShouldResolve("Mustermann Friederike\nSecureGo plus"),
    ).toBe(true);
    expect(merchantLogoShouldResolve("TEGUT FILIALE 3301 FRANKFURT")).toBe(
      true,
    );
    expect(merchantLogoShouldResolve("REWE MARKT")).toBe(true);
    expect(merchantLogoShouldResolve("tegut")).toBe(true);
    expect(merchantLogoShouldResolve("Anna Schmidt")).toBe(false);
    expect(merchantLogoShouldResolve("Anna Schmidt\nRent SecureGo plus")).toBe(
      false,
    );
    expect(merchantLogoShouldResolve("SecureGo plus")).toBe(false);
    expect(merchantLogoShouldResolve("CO2 Steuer")).toBe(false);
    expect(
      merchantLogoTransactionQuery("Mustermann Friederike\nSecureGo plus"),
    ).toBeNull();
    const pins = [
      { phrase: "plus", domain: "plus.nl" },
      { phrase: "rewe", domain: "rewe.de" },
      { phrase: "tegut", domain: "tegut.de" },
      { phrase: "lime", domain: "li.me" },
      { phrase: "paypal", domain: "paypal.com" },
    ];
    expect(
      merchantLogoPlannedMatch("PAYPAL *NETFLIX.COM LONDON UK", pins),
    ).toEqual({ kind: "domain", domain: "netflix.com" });
    expect(merchantLogoPlannedMatch("REWE MARKT\nSecureGo plus", pins)).toEqual(
      { kind: "phrase", domain: "rewe.de" },
    );
    expect(
      merchantLogoPlannedMatch("Mustermann Friederike\nSecureGo plus", pins),
    ).toEqual({ kind: "none" });
    expect(
      merchantLogoPlannedMatch("TEGUT FILIALE 3301 FRANKFURT", pins),
    ).toEqual({ kind: "phrase", domain: "tegut.de" });
    expect(
      merchantLogoPlannedMatch(
        "DE FRANKFURT EUR 0,99 Umsatz vom 03.10.2026 Lime Prime Unp3",
        pins,
      ),
    ).toEqual({ kind: "phrase", domain: "li.me" });
    expect(merchantLogoPlannedMatch("JET TANKSTELLE FRANKFURT", pins)).toEqual({
      kind: "query",
      descriptor: "jet tankstelle frankfurt",
      country: null,
    });
    expect(merchantLogoPlannedMatch("Anna Schmidt", pins)).toEqual({
      kind: "none",
    });
    expect(merchantLogoSwappedName("friederike mustermann")).toBe(
      "mustermann friederike",
    );
    expect(merchantLogoSwappedName("rewe")).toBeNull();
    expect(merchantLogoSwappedName("anna anna")).toBeNull();
  });

  it("keeps a surname-first person without a company signal off the wire", () => {
    expect(
      merchantLogoTransactionQuery("Kowalczyk Anna Miete Oktober"),
    ).toBeNull();
    expect(merchantLogoTransactionQuery("Mueller Thomas")).toBeNull();
  });

  it("keeps Bolt when the reference is glued to the shop", () => {
    expect(
      merchantLogoTransactionQuery("BOLT.EU/P/2610131305 EE Tallinn EUR 0,99"),
    ).toEqual({
      kind: "domain",
      domain: "bolt.eu",
      country: "EE",
    });
    expect(
      merchantLogoPlannedMatch(
        "BOLT.EUR2610131306 EE Tallinn\nEUR 2,62 Umsatz vom 13.10.2026 Visa Hauptkarte",
        [{ phrase: "bolt", domain: "bolt.eu" }],
      ),
    ).toEqual({ kind: "phrase", domain: "bolt.eu" });
    expect(
      merchantLogoTransactionQuery("BOLT.EUR2610131306 EE Tallinn"),
    ).toEqual({
      kind: "text",
      descriptor: "bolt",
      country: null,
    });
  });

  it("does not read a street or a reference number as the shop", () => {
    const memo = "DM Drogerie/Neben Weg 48/Frankfurt am Main/DE";
    const slip = `dm Drogeriemarkt Sagt Danke\n${memo}`;
    const memoQuery = merchantLogoTransactionQuery(memo);
    const slipQuery = merchantLogoTransactionQuery(slip);
    expect(memoQuery).not.toEqual({
      kind: "text",
      descriptor: "weg",
      country: "DE",
    });
    expect(slipQuery).not.toEqual({
      kind: "text",
      descriptor: "weg",
      country: "DE",
    });
    expect(merchantLogoBookingQuery(memo)).not.toEqual({
      kind: "text",
      descriptor: "weg",
      country: "DE",
    });
    expect(merchantLogoResolveInput(slip)).not.toBe("weg");
    expect(
      merchantLogoTransactionQuery("REWE Neben Weg 48/Frankfurt/DE"),
    ).not.toEqual({ kind: "text", descriptor: "weg", country: "DE" });
    expect(merchantLogoTransactionQuery("EDEKA MARKT/BERLIN/DE")).toEqual({
      kind: "text",
      descriptor: "edeka markt",
      country: "DE",
    });
    expect(
      merchantLogoPlannedMatch(slip, [{ phrase: "weg", domain: "weg.net" }]),
    ).not.toEqual({ kind: "phrase", domain: "weg.net" });
    expect(merchantLogoTransactionQuery("REWE KDNR4711234")).toEqual({
      kind: "text",
      descriptor: "rewe",
      country: null,
    });
    expect(merchantLogoBookingQuery("REWE KDNR4711234")).toEqual({
      kind: "text",
      descriptor: "rewe",
      country: null,
    });
    expect(merchantLogoTransactionQuery("KUNDENNR4711234")).toBeNull();
    expect(merchantLogoBookingQuery("KUNDENNR4711234")).toBeNull();
    expect(merchantLogoTransactionQuery("VERTRAG 123456789 KDNR4711234")).toBe(
      null,
    );
  });

  it("drops an email, a phone number, and a long reference", () => {
    const mail = merchantLogoTransactionQuery("REWE max.muster@example.com");
    expect(JSON.stringify(mail)).not.toContain("example");
    const phone = merchantLogoTransactionQuery("REWE MARKT +49 69 1234567");
    expect(JSON.stringify(phone)).not.toContain("1234567");
    const ref = merchantLogoTransactionQuery("VODAFONE GMBH KDNR4711234");
    expect(JSON.stringify(ref)).not.toMatch(/4711234/i);
    const bare = merchantLogoTransactionQuery("VERTRAG 123456789 KDNR4711234");
    expect(JSON.stringify(bare)).not.toMatch(/\d{5,}/);
  });

  it("drops an IBAN before the company token", () => {
    expect(merchantLogoResolveInput("TEGUT DE89370400440532013000")).toBe(
      "tegut",
    );
  });

  it("accepts a registrable host and rejects the logo vendor", () => {
    expect(canonicalMerchantDomain("WWW.Tegut.de.")).toBe("tegut.de");
    expect(isMerchantLogoHostname("logo.dev")).toBe(false);
    expect(isMerchantLogoHostname("localhost")).toBe(false);
    expect(canonicalMerchantDomain("not a domain")).toBeNull();
  });
});
