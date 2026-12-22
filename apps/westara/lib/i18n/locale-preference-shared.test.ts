import { describe, expect, it } from "vitest";

import {
  pickLocaleFromAcceptLanguage,
  resolveCaptainLocale,
} from "@/lib/i18n/locale-preference-shared";

describe("resolveCaptainLocale", () => {
  it("prefers cookie over stored preference and Accept-Language", () => {
    expect(
      resolveCaptainLocale({
        cookie: "de",
        storedPreference: "en",
        acceptLanguage: "en-US,en;q=0.9",
      }),
    ).toBe("de");
  });

  it("uses cookie alone when no stored preference", () => {
    expect(
      resolveCaptainLocale({
        cookie: "de",
        acceptLanguage: "en-US,en;q=0.9",
      }),
    ).toBe("de");
  });

  it("lets this device's language beat a stored profile", () => {
    expect(
      resolveCaptainLocale({
        storedPreference: "en",
        acceptLanguage: "de-DE,de;q=0.9,en;q=0.8",
      }),
    ).toBe("de");

    expect(
      resolveCaptainLocale({
        storedPreference: "de",
        acceptLanguage: "en-US,en;q=0.9",
      }),
    ).toBe("en");
  });

  it("uses the stored profile when the device language is unsupported", () => {
    expect(
      resolveCaptainLocale({
        storedPreference: "de",
        acceptLanguage: "sv-SE,sv;q=0.9",
      }),
    ).toBe("de");
  });
});

describe("pickLocaleFromAcceptLanguage", () => {
  it("ignores unsupported languages", () => {
    expect(pickLocaleFromAcceptLanguage("sv-SE,sv;q=0.9")).toBeNull();
  });

  it("ranks by q-value, not header order", () => {
    expect(pickLocaleFromAcceptLanguage("en;q=0.1,de;q=0.9")).toBe("de");
  });

  it("accepts Greek as a product locale", () => {
    expect(pickLocaleFromAcceptLanguage("el-GR,el;q=0.9")).toBe("el");
  });

  it("accepts Spanish as a product locale", () => {
    expect(pickLocaleFromAcceptLanguage("es-ES,es;q=0.9")).toBe("es");
  });

  it("accepts French as a product locale", () => {
    expect(pickLocaleFromAcceptLanguage("fr-FR,fr;q=0.9")).toBe("fr");
  });

  it("accepts Italian as a product locale", () => {
    expect(pickLocaleFromAcceptLanguage("it-IT,it;q=0.9")).toBe("it");
  });

  it("accepts Portuguese as a product locale", () => {
    expect(pickLocaleFromAcceptLanguage("pt-PT,pt;q=0.9")).toBe("pt");
  });

  it("accepts Dutch as a product locale", () => {
    expect(pickLocaleFromAcceptLanguage("nl-NL,nl;q=0.9")).toBe("nl");
  });

  it("accepts Danish as a product locale", () => {
    expect(pickLocaleFromAcceptLanguage("da-DK,da;q=0.9")).toBe("da");
  });

  it("accepts Polish as a product locale", () => {
    expect(pickLocaleFromAcceptLanguage("pl-PL,pl;q=0.9")).toBe("pl");
  });
});
