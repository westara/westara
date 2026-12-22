import { describe, expect, it } from "vitest";

import {
  logoImageContentType,
  merchantLogoBookingSource,
  merchantLogoCacheAction,
  merchantLogoIsFresh,
  merchantLogoMissIsFinal,
  merchantLogoPhraseDomain,
  merchantLogoShouldRefreshMiss,
  merchantLogoThemeFromQuery,
  merchantMonogram,
  normalizeMerchantLabel,
} from "@/lib/captain/merchants/merchant-logo-shared";

describe("merchantLogoBookingSource", () => {
  it("sends no logo text for a Kontotransfer between account holders", () => {
    expect(
      merchantLogoBookingSource({
        payee: "Anna Schmidt\nRent SecureGo plus",
        category: "Account transfer",
      }),
    ).toBe("");
    expect(
      merchantLogoBookingSource({
        payee: "Anna Schmidt",
        category: "Transfer",
      }),
    ).toBe("");
  });

  it("keeps a shop payee for a spending category", () => {
    expect(
      merchantLogoBookingSource({
        payee: "REWE Markt",
        category: "Groceries",
      }),
    ).toBe("REWE Markt");
  });
});

const PINS = [
  { phrase: "dm drogerie", domain: "dm.de" },
  { phrase: "dm fil", domain: "dm.de" },
  { phrase: "db vertrieb", domain: "bahn.de" },
  { phrase: "world vision", domain: "worldvision.de" },
  { phrase: "mcdonalds", domain: "mcdonalds.com" },
  { phrase: "mcdonald", domain: "mcdonalds.com" },
  { phrase: "rewe", domain: "rewe.de" },
  { phrase: "hofer", domain: "hofer.at" },
  { phrase: "billa", domain: "billa.at" },
  { phrase: "tegut", domain: "tegut.de" },
  { phrase: "amzn", domain: "amazon.de" },
  { phrase: "o2", domain: "o2online.de" },
] as const;

describe("merchantLogoPhraseDomain", () => {
  it("matches a whole phrase and lets the longest phrase win", () => {
    expect(merchantLogoPhraseDomain("REWE MARKT GMBH", PINS)).toBe("rewe.de");
    expect(merchantLogoPhraseDomain("AMZN Mktp DE", PINS)).toBe("amazon.de");
    expect(merchantLogoPhraseDomain("DM-DROGERIE MARKT", PINS)).toBe("dm.de");
    expect(merchantLogoPhraseDomain("DM FIL.2416", PINS)).toBe("dm.de");
    expect(merchantLogoPhraseDomain("DB VERTRIEB GMBH", PINS)).toBe("bahn.de");
    expect(
      merchantLogoPhraseDomain("World Vision Deutschland e.V.", PINS),
    ).toBe("worldvision.de");
    expect(
      merchantLogoPhraseDomain("Hofer Dank\nAT Tamsweg EUR 12,20 Umsatz", PINS),
    ).toBe("hofer.at");
    expect(merchantLogoPhraseDomain("BILLA DANKT WIEN", PINS)).toBe("billa.at");
    expect(
      merchantLogoPhraseDomain("00297 MCDONALDS/FRANKFURT/DE 25.09.2026", PINS),
    ).toBe("mcdonalds.com");
    expect(merchantLogoPhraseDomain("McDonald's", PINS)).toBe("mcdonalds.com");
    expect(merchantLogoPhraseDomain("TEGUT SAGT DANKE", PINS)).toBe("tegut.de");
  });

  it("ignores people, a bare token, and a letter inside a longer word", () => {
    expect(merchantLogoPhraseDomain("Anna Schmidt", PINS)).toBeNull();
    expect(merchantLogoPhraseDomain("PayPal Europe", PINS)).toBeNull();
    expect(merchantLogoPhraseDomain("DB", PINS)).toBeNull();
    expect(merchantLogoPhraseDomain("", PINS)).toBeNull();
    expect(merchantLogoPhraseDomain("O2-DE", PINS)).toBe("o2online.de");
    expect(merchantLogoPhraseDomain("CO2 Steuer", PINS)).toBeNull();
    expect(merchantLogoPhraseDomain("REWE MARKT GMBH", [])).toBeNull();
  });

  it("matches a short pin only as the first shop word", () => {
    const pins = [
      ...PINS,
      { phrase: "plus", domain: "plus.nl" },
      { phrase: "plus.nl", domain: "plus.nl" },
      { phrase: "jet.de", domain: "jet.de" },
      { phrase: "disney plus", domain: "disneyplus.com" },
      { phrase: "lime", domain: "li.me" },
    ];
    expect(merchantLogoPhraseDomain("SecureGo plus", pins)).toBeNull();
    expect(merchantLogoPhraseDomain("pushTAN photoTAN", pins)).toBeNull();
    expect(merchantLogoPhraseDomain("PIN payment PLUS", pins)).toBeNull();
    expect(merchantLogoPhraseDomain("PLUS Markt", pins)).toBe("plus.nl");
    expect(merchantLogoPhraseDomain("JET TANKSTELLE FRANKFURT", pins)).toBe(
      "jet.de",
    );
    expect(merchantLogoPhraseDomain("REWE MARKT\nSecureGo plus", pins)).toBe(
      "rewe.de",
    );
    expect(merchantLogoPhraseDomain("Kartenzahlung REWE", pins)).toBe(
      "rewe.de",
    );
    expect(merchantLogoPhraseDomain("Disney Plus", pins)).toBe(
      "disneyplus.com",
    );
    expect(merchantLogoPhraseDomain("lime prime", pins)).toBe("li.me");
    expect(merchantLogoPhraseDomain("CO2 Steuer", pins)).toBeNull();
    expect(merchantLogoPhraseDomain("O2-DE", pins)).toBe("o2online.de");
  });

  it("matches a hostname pin on the shop word", () => {
    const pins = [
      { phrase: "vercel.com", domain: "vercel.com" },
      { phrase: "shop.asfinag.at", domain: "shop.asfinag.at" },
      { phrase: "pending.uber.com", domain: "pending.uber.com" },
      { phrase: "amazon.co.uk", domain: "amazon.co.uk" },
    ];
    expect(
      merchantLogoPhraseDomain(
        "Vercel\nUS COVINA USD 0,82 KURS: 1,123288 1,00% AUSLANDSUMS",
        pins,
      ),
    ).toBe("vercel.com");
    expect(merchantLogoPhraseDomain("ASFINAG MAUT", pins)).toBeNull();
    expect(merchantLogoPhraseDomain("UBER TRIP", pins)).toBeNull();
    expect(merchantLogoPhraseDomain("AMAZON MARKETPLACE", pins)).toBe(
      "amazon.co.uk",
    );
    expect(merchantLogoPhraseDomain("pending.uber.com trip", pins)).toBe(
      "pending.uber.com",
    );
    expect(merchantLogoPhraseDomain("vercelcom", pins)).toBeNull();
  });

  it("normalizes punctuation without gluing tokens", () => {
    expect(normalizeMerchantLabel("O2-DE")).toBe("o2 de");
  });

  it("serves the dark file in dark mode and backfills a light-only row", () => {
    const fresh = {
      status: "ready" as const,
      fresh: true,
      hasLight: true,
      hasDark: false,
    };
    expect(merchantLogoThemeFromQuery("dark")).toBe("dark");
    expect(merchantLogoThemeFromQuery("light")).toBe("light");
    expect(merchantLogoThemeFromQuery(null)).toBe("light");
    expect(merchantLogoCacheAction(fresh, "light")).toEqual({
      action: "hit",
      variant: "light",
    });
    expect(merchantLogoCacheAction(fresh, "dark")).toEqual({
      action: "backfill-dark",
    });
    expect(
      merchantLogoCacheAction({ ...fresh, hasDark: true }, "dark"),
    ).toEqual({ action: "hit", variant: "dark" });
    expect(merchantLogoCacheAction({ ...fresh, fresh: false }, "dark")).toEqual(
      { action: "refetch" },
    );
    const freshMiss = merchantLogoCacheAction(
      { ...fresh, status: "missing", hasLight: false },
      "dark",
    );
    expect(freshMiss).toEqual({ action: "absent" });
    expect(merchantLogoMissIsFinal(freshMiss)).toBe(true);
    expect(merchantLogoMissIsFinal(freshMiss, true)).toBe(false);
    expect(merchantLogoMissIsFinal({ action: "refetch" }, true)).toBe(false);
    expect(merchantLogoShouldRefreshMiss(true, freshMiss)).toBe(true);
    expect(merchantLogoShouldRefreshMiss(false, freshMiss)).toBe(false);
    expect(merchantLogoShouldRefreshMiss(false, freshMiss, true)).toBe(true);
  });

  it("refreshes a missing logo after 30 days", () => {
    const fetched = new Date("2026-09-01T00:00:00.000Z");
    expect(
      merchantLogoIsFresh(
        fetched,
        "missing",
        Date.parse("2026-09-20T00:00:00.000Z"),
      ),
    ).toBe(true);
    expect(
      merchantLogoIsFresh(
        fetched,
        "missing",
        Date.parse("2026-10-02T00:00:00.000Z"),
      ),
    ).toBe(false);
  });
});

describe("logoImageContentType", () => {
  it("keeps webp, png, and jpeg and drops svg", () => {
    expect(logoImageContentType("image/webp")).toBe("image/webp");
    expect(logoImageContentType("image/png; charset=binary")).toBe("image/png");
    expect(logoImageContentType("IMAGE/JPEG")).toBe("image/jpeg");
    expect(logoImageContentType("image/svg+xml")).toBeNull();
    expect(logoImageContentType("image/gif")).toBeNull();
    expect(logoImageContentType(null)).toBeNull();
  });
});

describe("merchantMonogram", () => {
  it("takes the first letter or digit, upper-cased", () => {
    expect(merchantMonogram("Kroegers Broetchen")).toBe("K");
    expect(merchantMonogram("  *winter/hof")).toBe("W");
    expect(merchantMonogram("1&1 Telecom")).toBe("1");
    expect(merchantMonogram("Ölmühle")).toBe("Ö");
  });

  it("returns null without a letter or digit", () => {
    expect(merchantMonogram("—")).toBeNull();
    expect(merchantMonogram("")).toBeNull();
    expect(merchantMonogram(null)).toBeNull();
  });
});
