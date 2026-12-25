import { describe, expect, it } from "vitest";

import {
  bankHomeCountryFromUiLocale,
  CAPTAIN_LOCALE_LABELS,
  CAPTAIN_LOCALES,
  formatLocaleForUiLocale,
  inputNumberFormatLocale,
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
  it("formats English UI with English separators (en-GB)", () => {
    expect(numberFormatLocale("en-DE")).toBe("en-GB");
    expect(numberFormatLocale("en")).toBe("en-GB");
  });

  it("keeps every other product locale on its own Intl locale", () => {
    for (const tag of [
      "de-DE",
      "es-ES",
      "fr-FR",
      "it-IT",
      "pt-PT",
      "nl-NL",
      "da-DK",
      "pl-PL",
      "el-GR",
      "ru-DE",
      "ru-RU",
    ]) {
      expect(numberFormatLocale(tag)).toBe(tag);
    }
  });

  it("falls back to de-DE when no locale is given", () => {
    expect(numberFormatLocale("")).toBe("de-DE");
  });

  it("leaves explicit en-US alone", () => {
    expect(numberFormatLocale("en-US")).toBe("en-US");
  });
});

describe("inputNumberFormatLocale", () => {
  it("keeps European separators in editable fields for every product locale", () => {
    expect(inputNumberFormatLocale("en-DE")).toBe("de-DE");
    expect(inputNumberFormatLocale("fr-FR")).toBe("de-DE");
    expect(inputNumberFormatLocale("ru-RU")).toBe("de-DE");
    expect(inputNumberFormatLocale("")).toBe("de-DE");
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
