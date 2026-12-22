import { describe, expect, it } from "vitest";

import {
  formatLocaleForAppRequestLocale,
  isFullProductUiLocale,
  normalizeAppRequestLocale,
  resolveAppRequestLocale,
  toCaptainUiLocale,
} from "@/lib/i18n/app-request-locale-shared";

describe("normalizeAppRequestLocale", () => {
  it("accepts marketing catalog codes", () => {
    expect(normalizeAppRequestLocale("es")).toBe("es");
    expect(normalizeAppRequestLocale("fr-FR")).toBe("fr");
    expect(normalizeAppRequestLocale("nl")).toBe("nl");
  });

  it("rejects unknown tags", () => {
    expect(normalizeAppRequestLocale("xx")).toBeNull();
    expect(normalizeAppRequestLocale(null)).toBeNull();
  });
});

describe("resolveAppRequestLocale", () => {
  it("prefers cookie marketing locale over EN/DE profile", () => {
    expect(
      resolveAppRequestLocale({
        cookie: "es",
        storedPreference: "de",
        acceptLanguage: "en-US",
      }),
    ).toBe("es");
  });

  it("uses Accept-Language for non-EN/DE when cookie unset", () => {
    expect(
      resolveAppRequestLocale({
        acceptLanguage: "fr-FR,fr;q=0.9,en;q=0.8",
      }),
    ).toBe("fr");
  });

  it("lets this device's language beat a stored profile", () => {
    expect(
      resolveAppRequestLocale({
        storedPreference: "en",
        acceptLanguage: "de-DE,de;q=0.9,en;q=0.8",
      }),
    ).toBe("de");
    expect(
      resolveAppRequestLocale({
        storedPreference: "de",
        acceptLanguage: "en-US,en;q=0.9",
      }),
    ).toBe("en");
  });

  it("uses the stored profile when the device language is unsupported", () => {
    expect(
      resolveAppRequestLocale({
        storedPreference: "de",
        acceptLanguage: "sv-SE,sv;q=0.9",
      }),
    ).toBe("de");
  });

  it("prefers the locale handoff over the cookie", () => {
    expect(
      resolveAppRequestLocale({
        handoff: "fr",
        cookie: "de",
        acceptLanguage: "en-US",
      }),
    ).toBe("fr");
  });
});

describe("toCaptainUiLocale / isFullProductUiLocale", () => {
  it("maps funnel locales to EN product UI", () => {
    expect(toCaptainUiLocale("es")).toBe("es");
    expect(toCaptainUiLocale("fr")).toBe("fr");
    expect(toCaptainUiLocale("it")).toBe("it");
    expect(toCaptainUiLocale("pt")).toBe("pt");
    expect(toCaptainUiLocale("nl")).toBe("nl");
    expect(toCaptainUiLocale("da")).toBe("da");
    expect(toCaptainUiLocale("pl")).toBe("pl");
    expect(toCaptainUiLocale("de")).toBe("de");
    expect(toCaptainUiLocale("el")).toBe("el");
    expect(isFullProductUiLocale("es")).toBe(true);
    expect(isFullProductUiLocale("fr")).toBe(true);
    expect(isFullProductUiLocale("it")).toBe(true);
    expect(isFullProductUiLocale("pt")).toBe(true);
    expect(isFullProductUiLocale("nl")).toBe(true);
    expect(isFullProductUiLocale("da")).toBe(true);
    expect(isFullProductUiLocale("pl")).toBe(true);
    expect(isFullProductUiLocale("de")).toBe(true);
    expect(isFullProductUiLocale("ru")).toBe(true);
    expect(isFullProductUiLocale("el")).toBe(true);
  });
});

describe("formatLocaleForAppRequestLocale", () => {
  it("returns BCP 47 tags for formatters", () => {
    expect(formatLocaleForAppRequestLocale("en")).toBe("en-DE");
    expect(formatLocaleForAppRequestLocale("de")).toBe("de-DE");
    expect(formatLocaleForAppRequestLocale("pt")).toBe("pt-PT");
    expect(formatLocaleForAppRequestLocale("el")).toBe("el-GR");
  });
});
