import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { appLegalPageHrefs } from "@/lib/captain/legal/app-legal-hrefs";

const APP = fileURLToPath(new URL("../../..", import.meta.url));
const ORIGIN = "https://www.westara.io";

const LOCALES = [
  "da",
  "de",
  "el",
  "en",
  "es",
  "fr",
  "it",
  "nl",
  "pl",
  "pt",
  "ru",
] as const;

type Locale = (typeof LOCALES)[number];

const LABELS: Record<
  Locale,
  { navAria: string; privacy: string; imprint: string }
> = {
  da: {
    navAria: "Juridisk",
    privacy: "Privatliv",
    imprint: "Juridiske oplysninger",
  },
  de: {
    navAria: "Rechtliches",
    privacy: "Datenschutz",
    imprint: "Impressum",
  },
  el: {
    navAria: "Νομικά",
    privacy: "Απόρρητο",
    imprint: "Νομικές πληροφορίες",
  },
  en: {
    navAria: "Legal",
    privacy: "Privacy",
    imprint: "Legal notice",
  },
  es: {
    navAria: "Información legal",
    privacy: "Privacidad",
    imprint: "Aviso legal",
  },
  fr: {
    navAria: "Juridique",
    privacy: "Confidentialité",
    imprint: "Mentions légales",
  },
  it: {
    navAria: "Informazioni legali",
    privacy: "Privacy",
    imprint: "Note legali",
  },
  nl: {
    navAria: "Juridisch",
    privacy: "Privacy",
    imprint: "Colofon",
  },
  pl: {
    navAria: "Informacje prawne",
    privacy: "Prywatność",
    imprint: "Nota prawna",
  },
  pt: {
    navAria: "Jurídico",
    privacy: "Privacidade",
    imprint: "Aviso legal",
  },
  ru: {
    navAria: "Правовая информация",
    privacy: "Конфиденциальность",
    imprint: "Импрессум",
  },
};

function pageUrl(
  locale: string,
  page: "privacy" | "imprint" | "terms",
): string {
  const prefix = locale === "en" ? "" : `/${locale}`;
  return `${ORIGIN}${prefix}/${page}`;
}

type LegalFooter = {
  navAria: string;
  privacy: string;
  imprint: string;
  opensInNewTab: string;
};

function readJson(path: string): {
  nav?: { legalFooter?: LegalFooter };
  auth?: { site?: { legalLinksNewTabHint?: string } };
} {
  return JSON.parse(readFileSync(path, "utf8")) as {
    nav?: { legalFooter?: LegalFooter };
    auth?: { site?: { legalLinksNewTabHint?: string } };
  };
}

function legalFooter(
  kind: "snippet" | "messages",
  locale: string,
): LegalFooter {
  const path =
    kind === "snippet"
      ? resolve(APP, `lib/i18n/namespace-snippets/pages-common-${locale}.json`)
      : resolve(APP, `messages/${locale}.json`);
  const footer = readJson(path).nav?.legalFooter;
  if (!footer) throw new Error(`${locale} ${kind} missing nav.legalFooter`);
  return footer;
}

describe("appLegalPageHrefs", () => {
  it.each(LOCALES)(
    "returns the locale-correct privacy and imprint URL for %s",
    (locale) => {
      const hrefs = appLegalPageHrefs(locale, ORIGIN);
      expect(hrefs.privacyHref).toBe(pageUrl(locale, "privacy"));
      expect(hrefs.imprintHref).toBe(pageUrl(locale, "imprint"));
      expect(hrefs.termsHref).toBe(pageUrl(locale, "terms"));
      expect(hrefs.privacyHref).not.toContain("?");
      expect(hrefs.imprintHref).not.toContain("?");
    },
  );

  it("keeps German privacy off the Russian path", () => {
    const hrefs = appLegalPageHrefs("de", ORIGIN);
    expect(hrefs.privacyHref).toBe("https://www.westara.io/de/privacy");
    expect(hrefs.imprintHref).toBe("https://www.westara.io/de/imprint");
    expect(hrefs.privacyHref).not.toContain("/ru/");
  });

  it("leaves English on the unprefixed marketing path", () => {
    const hrefs = appLegalPageHrefs("en", ORIGIN);
    expect(hrefs.privacyHref).toBe("https://www.westara.io/privacy");
    expect(hrefs.imprintHref).toBe("https://www.westara.io/imprint");
  });

  it("keeps the locale prefix when a theme query is added", () => {
    expect(appLegalPageHrefs("de", ORIGIN, "dark").privacyHref).toBe(
      "https://www.westara.io/de/privacy?theme=dark",
    );
    expect(appLegalPageHrefs("en", ORIGIN, "dark").imprintHref).toBe(
      "https://www.westara.io/imprint?theme=dark",
    );
  });
});

describe("nav.legalFooter labels", () => {
  it.each(LOCALES)(
    "has privacy and imprint labels in snippets and messages for %s",
    (locale) => {
      const expected = LABELS[locale];
      const hint = readJson(
        resolve(
          APP,
          `lib/i18n/namespace-snippets/auth-marketing-${locale}.json`,
        ),
      ).auth?.site?.legalLinksNewTabHint;
      const snippet = legalFooter("snippet", locale);
      const messages = legalFooter("messages", locale);

      expect(snippet.privacy).toBe(expected.privacy);
      expect(snippet.imprint).toBe(expected.imprint);
      expect(snippet.navAria).toBe(expected.navAria);
      expect(snippet.privacy.length).toBeGreaterThan(0);
      expect(snippet.imprint.length).toBeGreaterThan(0);
      expect(snippet.opensInNewTab).toBe(hint);
      expect(snippet.opensInNewTab.length).toBeGreaterThan(0);
      expect(messages).toEqual(snippet);
    },
  );

  it("uses the established German and English names", () => {
    expect(legalFooter("snippet", "de")).toMatchObject({
      privacy: "Datenschutz",
      imprint: "Impressum",
      opensInNewTab: "Öffnet in neuem Tab",
    });
    expect(legalFooter("snippet", "en")).toMatchObject({
      privacy: "Privacy",
      imprint: "Legal notice",
      opensInNewTab: "Opens in a new tab",
    });
  });
});

describe("profile privacy link", () => {
  const notes = readFileSync(
    resolve(APP, "components/captain/notes-consent-checkbox.tsx"),
    "utf8",
  );
  const profile = readFileSync(
    resolve(APP, "components/captain/settings/profile-settings.tsx"),
    "utf8",
  );
  const about = readFileSync(
    resolve(APP, "components/captain/about/westara-about-surface.tsx"),
    "utf8",
  );

  it("follows the current locale instead of a hardcoded /ru path", () => {
    expect(notes).not.toContain("/ru/privacy");
    expect(profile).not.toContain("/ru/privacy");
    expect(notes).toContain("appLegalPageHrefs");
    expect(notes).toContain("localeOverride ?? intlLocale");
    expect(notes).not.toContain("useMarketingLegalHrefs");
    expect(profile).toContain("NotesConsentCheckbox");
  });

  it("builds the About legal rows from the same locale helper", () => {
    expect(about).toContain("useAppLegalPageHrefs");
    expect(about).toContain("legalHref(link.id)");
    expect(about).toContain("WESTARA_ABOUT_LEGAL_LINKS");
    expect(about).not.toContain("https://www.westara.io/privacy");
    expect(about).not.toContain("/ru/privacy");
  });
});
