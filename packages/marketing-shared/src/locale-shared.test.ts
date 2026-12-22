import { describe, expect, it } from "vitest";

import {
  appendLocalePreferenceSetCookieHeaders,
  buildLocaleBootstrapScriptSource,
  buildLocalePreferenceCookieWriteStrings,
  buildLocalePreferenceHostOnlyClearCookieString,
  DEFAULT_MARKETING_LOCALE,
  getMarketingLocaleOption,
  getMarketingOgLocale,
  isCaptainAppUiLocale,
  lastValidLocaleCookieValue,
  MARKETING_LOCALES,
  parseMarketingLocale,
  pickMarketingLocaleFromAcceptLanguage,
  pickMarketingLocaleFromLanguageTags,
  resolveLocaleCookieDomain,
  resolveMarketingHelpFaqLocale,
  resolveMarketingLegalBodyLocale,
  resolveMarketingLocale,
  withLocaleQueryParam,
} from "./locale-shared";

describe("parseMarketingLocale", () => {
  it("accepts bare codes and BCP 47 tags", () => {
    expect(parseMarketingLocale("de")).toBe("de");
    expect(parseMarketingLocale("es-ES")).toBe("es");
    expect(parseMarketingLocale("pt_BR")).toBe("pt");
    expect(parseMarketingLocale("xx")).toBeNull();
    expect(parseMarketingLocale(null)).toBeNull();
  });
});

describe("pickMarketingLocaleFromAcceptLanguage", () => {
  it("respects q-values and first supported tag", () => {
    expect(
      pickMarketingLocaleFromAcceptLanguage("fr-FR,fr;q=0.9,en;q=0.8"),
    ).toBe("fr");
    expect(pickMarketingLocaleFromAcceptLanguage("xx;q=1,de;q=0.5")).toBe("de");
    expect(pickMarketingLocaleFromAcceptLanguage("")).toBeNull();
  });
});

describe("lastValidLocaleCookieValue", () => {
  it("keeps the last valid cookie so a host-only value cannot shadow Domain", () => {
    expect(lastValidLocaleCookieValue(["en", "de"])).toBe("de");
    expect(lastValidLocaleCookieValue(["de", "nope"])).toBe("de");
    expect(lastValidLocaleCookieValue(["xx"])).toBeUndefined();
  });
});

describe("pickMarketingLocaleFromLanguageTags", () => {
  it("uses navigator order and skips unsupported tags", () => {
    expect(pickMarketingLocaleFromLanguageTags(["en-US", "de-DE"])).toBe("en");
    expect(pickMarketingLocaleFromLanguageTags(["sv-SE", "de-DE"])).toBe("de");
    expect(pickMarketingLocaleFromLanguageTags([])).toBeNull();
  });
});

describe("buildLocaleBootstrapScriptSource", () => {
  it("reads the cookie before navigator.languages and guards the reload", () => {
    const src = buildLocaleBootstrapScriptSource();
    const cookieIdx = src.indexOf("captain-locale-preference");
    const languagesIdx = src.indexOf("navigator.languages");
    const guardIdx = src.indexOf("captain-locale-boot");
    const reloadIdx = src.indexOf("location.replace");
    expect(cookieIdx).toBeGreaterThan(-1);
    expect(cookieIdx).toBeLessThan(languagesIdx);
    expect(guardIdx).toBeLessThan(reloadIdx);
    expect(src).toContain("de");
  });
});

describe("resolveMarketingLocale", () => {
  it("prefers cookie over Accept-Language", () => {
    expect(resolveMarketingLocale("it", "de")).toBe("it");
    expect(resolveMarketingLocale(null, "nl-NL")).toBe("nl");
    expect(resolveMarketingLocale(null, null)).toBe(DEFAULT_MARKETING_LOCALE);
  });

  it("prefers query/header handoff over cookie", () => {
    expect(resolveMarketingLocale("en", "de", "fr")).toBe("fr");
    expect(resolveMarketingLocale("de", null, "es-ES")).toBe("es");
  });
});

describe("locale cookie Domain handoff", () => {
  it("uses parent domain on westara hosts and host-only on localhost", () => {
    expect(resolveLocaleCookieDomain("app.westara.io")).toBe(".westara.io");
    expect(resolveLocaleCookieDomain("www.westara.io")).toBe(".westara.io");
    expect(resolveLocaleCookieDomain("localhost")).toBeUndefined();
  });

  it("clears host-only then writes Domain preference", () => {
    const clearPlain = buildLocalePreferenceHostOnlyClearCookieString({
      secure: false,
    });
    expect(clearPlain).toContain("max-age=0");
    expect(clearPlain).not.toContain("domain=");

    const writes = buildLocalePreferenceCookieWriteStrings("de", {
      hostname: "www.westara.io",
      secure: true,
    });
    expect(writes).toHaveLength(3);
    expect(writes[0]).toBe(clearPlain);
    expect(writes[2]).toContain("domain=.westara.io");
    expect(writes[2]).toContain("captain-locale-preference=de");
  });

  it("appends multiple Set-Cookie headers", () => {
    const headers = new Headers();
    appendLocalePreferenceSetCookieHeaders(headers, "fr", {
      hostname: "app.westara.io",
      secure: true,
    });
    const setCookies =
      typeof headers.getSetCookie === "function"
        ? headers.getSetCookie()
        : (headers.get("set-cookie")?.split(/,(?=[^;]+?=)/) ?? []);
    expect(setCookies.length).toBeGreaterThanOrEqual(2);
    expect(
      setCookies.some(
        (c) =>
          c.includes("captain-locale-preference=fr") &&
          c.includes("domain=.westara.io"),
      ),
    ).toBe(true);
  });

  it("appends locale query without clobber", () => {
    expect(withLocaleQueryParam("https://www.westara.io/privacy", "de")).toBe(
      "https://www.westara.io/privacy?locale=de",
    );
    expect(
      withLocaleQueryParam("https://www.westara.io/terms?locale=en", "de"),
    ).toBe("https://www.westara.io/terms?locale=en");
  });
});

describe("catalog helpers", () => {
  it("exposes options, OG tags, and FAQ/legal fallbacks", () => {
    expect(MARKETING_LOCALES).toContain("en");
    expect(MARKETING_LOCALES).toContain("de");
    expect(getMarketingLocaleOption("de").shortCode).toBe("DE");
    expect(getMarketingOgLocale("de")).toBe("de_DE");
    expect(resolveMarketingHelpFaqLocale("fr")).toBe("fr");
    expect(resolveMarketingHelpFaqLocale("it")).toBe("it");
    expect(resolveMarketingHelpFaqLocale("pt")).toBe("pt");
    expect(resolveMarketingHelpFaqLocale("ru")).toBe("ru");
    expect(resolveMarketingHelpFaqLocale("es")).toBe("es");
    expect(resolveMarketingHelpFaqLocale("el")).toBe("el");
    expect(resolveMarketingHelpFaqLocale("de")).toBe("de");
    expect(resolveMarketingHelpFaqLocale("nl")).toBe("nl");
    expect(resolveMarketingHelpFaqLocale("da")).toBe("da");
    expect(resolveMarketingHelpFaqLocale("pl")).toBe("pl");
    expect(resolveMarketingLegalBodyLocale("pl")).toBe("pl");
    expect(resolveMarketingLegalBodyLocale("es")).toBe("es");
    expect(resolveMarketingLegalBodyLocale("da")).toBe("da");
    expect(resolveMarketingLegalBodyLocale("el")).toBe("el");
    expect(resolveMarketingLegalBodyLocale("it")).toBe("it");
    expect(resolveMarketingLegalBodyLocale("nl")).toBe("nl");
    expect(resolveMarketingLegalBodyLocale("pt")).toBe("pt");
    expect(resolveMarketingLegalBodyLocale("fr")).toBe("fr");
    expect(resolveMarketingLegalBodyLocale("ru")).toBe("ru");
    expect(resolveMarketingLegalBodyLocale("de")).toBe("de");
    expect(resolveMarketingLegalBodyLocale("en")).toBe("en");
  });
});

describe("isCaptainAppUiLocale", () => {
  it("is true for every marketing catalog language", () => {
    expect(isCaptainAppUiLocale("en")).toBe(true);
    expect(isCaptainAppUiLocale("de")).toBe(true);
    expect(isCaptainAppUiLocale("es")).toBe(true);
    expect(isCaptainAppUiLocale("fr")).toBe(true);
    expect(isCaptainAppUiLocale("it")).toBe(true);
    expect(isCaptainAppUiLocale("pt")).toBe(true);
    expect(isCaptainAppUiLocale("nl")).toBe(true);
    expect(isCaptainAppUiLocale("da")).toBe(true);
    expect(isCaptainAppUiLocale("pl")).toBe(true);
    expect(isCaptainAppUiLocale("el")).toBe(true);
    expect(isCaptainAppUiLocale("ru")).toBe(true);
  });
});
