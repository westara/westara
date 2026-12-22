import { describe, expect, it } from "vitest";

import {
  bankHomeCountryFromUiLocale,
  CAPTAIN_LOCALE_LABELS,
  CAPTAIN_LOCALES,
  formatLocaleForUiLocale,
  numberFormatLocale,
  numericDateFormatLocale,
  usesEuropeanDateOrder,
} from "@/lib/i18n/config";

describe("CAPTAIN_LOCALE_LABELS", () => {
  it("names every product locale for the Profile select", () => {
    for (const locale of CAPTAIN_LOCALES) {
      expect(CAPTAIN_LOCALE_LABELS[locale].label.trim().length).toBeGreaterThan(
        0,
      );
      expect(CAPTAIN_LOCALE_LABELS[locale].shortLabel).toMatch(/^[A-Z]{2}$/);
    }
  });
});

describe("formatLocaleForUiLocale", () => {
  it("maps English UI to en-DE (European region, English names)", () => {
    expect(formatLocaleForUiLocale("en")).toBe("en-DE");
    expect(formatLocaleForUiLocale("de")).toBe("de-DE");
    expect(formatLocaleForUiLocale("es")).toBe("es-ES");
    expect(formatLocaleForUiLocale("fr")).toBe("fr-FR");
    expect(formatLocaleForUiLocale("it")).toBe("it-IT");
    expect(formatLocaleForUiLocale("pt")).toBe("pt-PT");
    expect(formatLocaleForUiLocale("nl")).toBe("nl-NL");
    expect(formatLocaleForUiLocale("da")).toBe("da-DK");
    expect(formatLocaleForUiLocale("pl")).toBe("pl-PL");
    expect(formatLocaleForUiLocale("el")).toBe("el-GR");
    expect(formatLocaleForUiLocale("ru")).toBe("ru-DE");
  });
});

describe("bankHomeCountryFromUiLocale", () => {
  it("uses the format-locale region for every product UI language", () => {
    for (const locale of CAPTAIN_LOCALES) {
      const region = formatLocaleForUiLocale(locale).split("-")[1];
      expect(bankHomeCountryFromUiLocale(locale)).toBe(region);
    }
  });
});

describe("numberFormatLocale", () => {
  it("remaps product locales to European separators", () => {
    expect(numberFormatLocale("en-DE")).toBe("de-DE");
    expect(numberFormatLocale("de-DE")).toBe("de-DE");
    expect(numberFormatLocale("es-ES")).toBe("de-DE");
    expect(numberFormatLocale("fr-FR")).toBe("de-DE");
    expect(numberFormatLocale("it-IT")).toBe("de-DE");
    expect(numberFormatLocale("pt-PT")).toBe("de-DE");
    expect(numberFormatLocale("nl-NL")).toBe("de-DE");
    expect(numberFormatLocale("da-DK")).toBe("de-DE");
    expect(numberFormatLocale("pl-PL")).toBe("de-DE");
    expect(numberFormatLocale("el-GR")).toBe("de-DE");
    expect(numberFormatLocale("ru-DE")).toBe("de-DE");
  });

  it("leaves explicit en-US alone", () => {
    expect(numberFormatLocale("en-US")).toBe("en-US");
  });
});

describe("numericDateFormatLocale", () => {
  it("uses DD.MM.YYYY for product locales", () => {
    expect(numericDateFormatLocale("en-DE")).toBe("de-DE");
    expect(numericDateFormatLocale("de-DE")).toBe("de-DE");
  });
});

describe("usesEuropeanDateOrder", () => {
  it("treats de-* and en-DE as day-first", () => {
    expect(usesEuropeanDateOrder("de-DE")).toBe(true);
    expect(usesEuropeanDateOrder("en-DE")).toBe(true);
    expect(usesEuropeanDateOrder("es-ES")).toBe(true);
    expect(usesEuropeanDateOrder("fr-FR")).toBe(true);
    expect(usesEuropeanDateOrder("it-IT")).toBe(true);
    expect(usesEuropeanDateOrder("pt-PT")).toBe(true);
    expect(usesEuropeanDateOrder("nl-NL")).toBe(true);
    expect(usesEuropeanDateOrder("da-DK")).toBe(true);
    expect(usesEuropeanDateOrder("pl-PL")).toBe(true);
    expect(usesEuropeanDateOrder("el-GR")).toBe(true);
    expect(usesEuropeanDateOrder("ru-DE")).toBe(true);
    expect(usesEuropeanDateOrder("en-US")).toBe(false);
  });
});
