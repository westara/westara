import { describe, expect, it } from "vitest";

import {
  aispLegalNamesForProviders,
  DEFAULT_MARKETING_LEGAL_OPERATOR,
  EXAMPLE_MARKETING_LEGAL_PHONE,
  EXAMPLE_MARKETING_LEGAL_VAT_ID,
  FRENCH_NARROW_NO_BREAK_SPACE,
  formatLegalUpdatedStamp,
  getMarketingPrivacyCta,
  isPolicyVersionDate,
  laterPolicyVersion,
  MARKETING_LEGAL_PHONE_PLACEHOLDER,
  MARKETING_LEGAL_POLICY_VERSION,
  marketingCookieConsentCopy,
  marketingFooterCityLine,
  marketingFooterCopyright,
  marketingFooterOperatorPlate,
  marketingImprintCopy,
  marketingPrivacyCopy,
  marketingTermsCopy,
  parseMarketingCookieConsent,
  publicLegalPhone,
  publicLegalVatId,
  resolveMarketingLegalOperator,
  WESTARA_AIS_AISP_BANKSAPI_LEGAL_NAME,
  WESTARA_AIS_AISP_LEGAL_NAME,
  WESTARA_AIS_AISP_LEGAL_NAMES,
} from "./legal-content-shared";
import { MARKETING_LOCALES } from "./locale-shared";

const LEGAL_IDENTITY_LINE =
  "Westara GbR, Inhaber Marco Graf und Olga Graf, Mittelweg 26, 60318 Frankfurt am Main";
const LEGAL_IDENTITY_AGB_DE =
  "Anbieter ist die Westara GbR, Inhaber Marco Graf und Olga Graf, Mittelweg 26, 60318 Frankfurt am Main, Deutschland (Marke: Westara; Rechtsform: GbR).";

describe("aispLegalNamesForProviders", () => {
  it("names one AISP, both when unset, and locale join", () => {
    expect(aispLegalNamesForProviders(["finapi"])).toBe(
      WESTARA_AIS_AISP_LEGAL_NAME,
    );
    expect(aispLegalNamesForProviders(["banksapi"])).toBe(
      WESTARA_AIS_AISP_BANKSAPI_LEGAL_NAME,
    );
    expect(aispLegalNamesForProviders([])).toBe(WESTARA_AIS_AISP_LEGAL_NAMES);
    expect(aispLegalNamesForProviders(["finapi", "banksapi"], "de")).toBe(
      `${WESTARA_AIS_AISP_LEGAL_NAME} oder ${WESTARA_AIS_AISP_BANKSAPI_LEGAL_NAME}`,
    );
  });
});

describe("isPolicyVersionDate", () => {
  it("accepts real dates and rejects impossible ones", () => {
    expect(isPolicyVersionDate("2026-10-08")).toBe(true);
    expect(isPolicyVersionDate(" 2028-02-29 ")).toBe(true);
    expect(isPolicyVersionDate("2026-13-45")).toBe(false);
    expect(isPolicyVersionDate("2026-02-30")).toBe(false);
    expect(isPolicyVersionDate("soon")).toBe(false);
  });
});

describe("laterPolicyVersion", () => {
  it("keeps the code constant when the stored value is older", () => {
    expect(laterPolicyVersion("2026-08-13", "2026-10-08")).toBe("2026-10-08");
  });

  it("uses the stored value when it is newer", () => {
    expect(laterPolicyVersion("2026-11-02", "2026-10-08")).toBe("2026-11-02");
  });

  it("ignores empty or non-ISO stored values", () => {
    expect(laterPolicyVersion(null, "2026-10-08")).toBe("2026-10-08");
    expect(laterPolicyVersion("  ", "2026-10-08")).toBe("2026-10-08");
    expect(laterPolicyVersion("13.08.2027", "2026-10-08")).toBe("2026-10-08");
  });

  it("ignores stored values that are not real calendar dates", () => {
    expect(laterPolicyVersion("2026-13-45", "2026-10-08")).toBe("2026-10-08");
    expect(laterPolicyVersion("2027-02-30", "2026-10-08")).toBe("2026-10-08");
    expect(laterPolicyVersion("2028-02-29", "2026-10-08")).toBe("2028-02-29");
  });

  it("applies when an Ops override resolves the operator", () => {
    expect(
      resolveMarketingLegalOperator({ policyVersion: "2026-08-13" })
        .policyVersion,
    ).toBe(MARKETING_LEGAL_POLICY_VERSION);
    expect(
      resolveMarketingLegalOperator({ policyVersion: "2099-01-01" })
        .policyVersion,
    ).toBe("2099-01-01");
  });
});

describe("resolveMarketingLegalOperator", () => {
  it("defaults to Westara GbR with Marco Graf then Olga Graf", () => {
    const op = resolveMarketingLegalOperator({});
    expect(op.operatorName).toBe("Westara GbR");
    expect(op.legalForm).toBe("GbR");
    expect(op.partners).toEqual(["Marco Graf", "Olga Graf"]);
    expect(op.partners[0]).toBe("Marco Graf");
    expect(op.partners[1]).toBe("Olga Graf");
    expect(op.addressLines).toContain("Mittelweg 26");
    expect(op.addressLines).toContain("60318 Frankfurt am Main");
    expect(op.email).toBe("legal@westara.io");
    expect(op.phone).toBeNull();
    expect(op.vatId).toBeNull();
    expect(op.policyVersion).toBe(MARKETING_LEGAL_POLICY_VERSION);
  });

  it("treats example and placeholder phone/VAT as unset", () => {
    expect(publicLegalPhone(EXAMPLE_MARKETING_LEGAL_PHONE)).toBeNull();
    expect(publicLegalPhone(MARKETING_LEGAL_PHONE_PLACEHOLDER)).toBeNull();
    expect(publicLegalVatId(EXAMPLE_MARKETING_LEGAL_VAT_ID)).toBeNull();
    const op = resolveMarketingLegalOperator({
      phone: EXAMPLE_MARKETING_LEGAL_PHONE,
      vatId: EXAMPLE_MARKETING_LEGAL_VAT_ID,
    });
    expect(op.phone).toBeNull();
    expect(op.vatId).toBeNull();
  });

  it("overrides from env", () => {
    const op = resolveMarketingLegalOperator({
      operatorName: "Test GbR",
      address: "Street 1\nCity",
      email: "legal@example.com",
      partners: "Ada Lovelace;Alan Turing",
      phone: "+49 69 0000",
      vatId: "DE123",
      legalForm: "GbR",
    });
    expect(op.operatorName).toBe("Test GbR");
    expect(op.addressLines).toEqual(["Street 1", "City"]);
    expect(op.email).toBe("legal@example.com");
    expect(op.partners).toEqual(["Ada Lovelace", "Alan Turing"]);
    expect(op.phone).toBe("+49 69 0000");
    expect(op.vatId).toBe("DE123");
  });
});

describe("legal identity line", () => {
  const op = DEFAULT_MARKETING_LEGAL_OPERATOR;

  it("names Marco Graf before Olga Graf on the Impressum provider", () => {
    for (const locale of MARKETING_LOCALES) {
      const line = marketingImprintCopy(locale, op).providerLine;
      expect(line, locale).toBe(LEGAL_IDENTITY_LINE);
      expect(line.indexOf("Marco Graf"), locale).toBeLessThan(
        line.indexOf("Olga Graf"),
      );
    }
  });

  it("puts the same line on the German privacy controller", () => {
    const body = marketingPrivacyCopy("de", op).sections[0]?.body ?? "";
    expect(body).toContain(LEGAL_IDENTITY_LINE);
    expect(body.indexOf("Marco Graf")).toBeLessThan(body.indexOf("Olga Graf"));
  });

  it("puts the same line in AGB §1 in every locale", () => {
    for (const locale of MARKETING_LOCALES) {
      const body = marketingTermsCopy(locale, op).sections[0]?.body ?? "";
      expect(body, locale).toContain(LEGAL_IDENTITY_LINE);
      expect(body.indexOf("Marco Graf"), locale).toBeLessThan(
        body.indexOf("Olga Graf"),
      );
    }
    expect(marketingTermsCopy("de", op).sections[0]?.body).toContain(
      LEGAL_IDENTITY_AGB_DE,
    );
  });
});

describe("marketing footer plate helpers", () => {
  it("strips PLZ and builds operator · city plate", () => {
    expect(marketingFooterCityLine(DEFAULT_MARKETING_LEGAL_OPERATOR)).toBe(
      "Frankfurt am Main",
    );
    expect(marketingFooterOperatorPlate(DEFAULT_MARKETING_LEGAL_OPERATOR)).toBe(
      "Westara GbR · Frankfurt am Main",
    );
  });

  it("fills copyright year", () => {
    expect(marketingFooterCopyright("© {year} Westara · {year}", 2026)).toBe(
      "© 2026 Westara · 2026",
    );
    expect(marketingFooterCopyright("© {year} Westara", 2026)).toBe(
      "© 2026 Westara",
    );
  });
});

describe("parseMarketingCookieConsent", () => {
  it("accepts essential and all only", () => {
    expect(parseMarketingCookieConsent("essential")).toBe("essential");
    expect(parseMarketingCookieConsent("all")).toBe("all");
    expect(parseMarketingCookieConsent("track-everything")).toBeNull();
    expect(parseMarketingCookieConsent(null)).toBeNull();
  });
});

describe("newsletter is section 21", () => {
  it("points the Resend line at section 21 and adds no second heading", () => {
    for (const locale of MARKETING_LOCALES) {
      const doc = marketingPrivacyCopy(locale);
      const notes = doc.sections.filter((section) =>
        section.heading.trim().startsWith("21."),
      );
      expect(notes, locale).toHaveLength(1);
      expect(
        doc.sections.some((section) => section.heading.trim() === "Newsletter"),
        locale,
      ).toBe(false);
      const blob = doc.sections
        .flatMap((section) => [
          section.heading,
          section.body,
          ...(section.bullets ?? []),
        ])
        .join("\n");
      expect(blob, locale).toMatch(/21/);
      expect(blob, locale).toMatch(
        /[Nn]ewsletter|[Bb]oletín|nyhedsbrev|nieuwsbrief|рассылк/,
      );
    }
    const de = marketingPrivacyCopy("de");
    const deNotes = de.sections.find((section) =>
      section.heading.startsWith("21."),
    );
    expect(deNotes?.body).toContain(
      "Diese Notizen sind der Newsletter dieser Erklärung.",
    );
    expect(deNotes?.body).toContain(
      "Wurde die Adresse ohne diesen Link als bestätigt markiert",
    );
    const en = marketingPrivacyCopy("en");
    const enNotes = en.sections.find((section) =>
      section.heading.startsWith("21."),
    );
    expect(enNotes?.body).toContain(
      "These notes are the newsletter in this policy.",
    );
    expect(enNotes?.body).toContain(
      "If the address was marked confirmed without that link",
    );
  });
});

describe("legal copy EN/DE", () => {
  const op = DEFAULT_MARKETING_LEGAL_OPERATOR;

  function docBlob(doc: {
    lead: string;
    sections: { heading: string; body: string; bullets?: string[] }[];
  }) {
    return `${doc.lead}\n${doc.sections.map((s) => `${s.heading}\n${s.body}\n${(s.bullets ?? []).join("\n")}`).join("\n")}`;
  }

  it("imprint cites DDG not TMG and covers mandatory notices", () => {
    for (const locale of ["en", "de"] as const) {
      const doc = marketingImprintCopy(locale, op);
      expect(doc.lead).toMatch(/DDG/);
      expect(doc.lead).not.toMatch(/TMG/);
      expect(doc.phoneIsPlaceholder).toBe(true);
      expect(doc.phoneDisplay).toBe("");
      expect(doc).not.toHaveProperty("vatDisplay");
      const blob = docBlob({ lead: doc.lead, sections: doc.sections });
      expect(blob.toLowerCase()).toMatch(
        /gesamtschuldnerisch|jointly and severally/,
      );
      expect(blob).toMatch(/MStV|18/);
      expect(blob).toMatch(/2025|ODR|OS-Plattform|Online Dispute/i);
      expect(blob.toLowerCase()).toMatch(
        /nicht.*verbraucherschlicht|neither obliged|not willing|nicht bereit/,
      );
    }
  });

  it("imprint uses real phone and vat when provided", () => {
    const withContact = resolveMarketingLegalOperator({
      phone: "+49 69 123456",
      vatId: "DE123456789",
    });
    const doc = marketingImprintCopy("de", withContact);
    expect(doc.phoneIsPlaceholder).toBe(false);
    expect(doc.phoneDisplay).toBe("+49 69 123456");
    expect(doc).not.toHaveProperty("vatDisplay");
    expect(JSON.stringify(doc)).not.toContain("DE123456789");
    expect(marketingPrivacyCopy("de", withContact).sections[0]?.body).toContain(
      "Telefon: +49 69 123456",
    );
    expect(
      marketingTermsCopy("en", withContact).sections.find((section) =>
        section.heading.startsWith("17."),
      )?.body,
    ).toContain("Phone: +49 69 123456");
  });

  it("omits phone and VAT from privacy and terms when unset", () => {
    const unset = resolveMarketingLegalOperator({});
    for (const locale of ["en", "de", "ru"] as const) {
      const privacy = docBlob(marketingPrivacyCopy(locale, unset));
      const terms = docBlob(marketingTermsCopy(locale, unset));
      expect(privacy).not.toMatch(/Telefon:|Phone:/);
      expect(privacy).not.toContain(MARKETING_LEGAL_PHONE_PLACEHOLDER);
      expect(terms).not.toMatch(/Telefon:|Phone:/);
      expect(terms).not.toContain(MARKETING_LEGAL_PHONE_PLACEHOLDER);
      expect(privacy).not.toContain(EXAMPLE_MARKETING_LEGAL_VAT_ID);
      expect(terms).not.toContain(EXAMPLE_MARKETING_LEGAL_VAT_ID);
    }
  });

  it("privacy covers processors, cookies, HBDI, rights, DPIA, breach, AIS", () => {
    for (const locale of ["en", "de"] as const) {
      const doc = marketingPrivacyCopy(locale, op);
      const blob = docBlob(doc).toLowerCase();
      expect(blob).toMatch(/vercel|stripe|neon|xai/);
      expect(blob).not.toMatch(/btcpay/);
      expect(blob).toMatch(/aisp|account information|psd2|csv|camt/);
      expect(blob).toMatch(/eu-central|frankfurt|eu\b/);
      expect(blob).toMatch(/cookie|ttdsg|einwilligung|consent/);
      expect(docBlob(doc)).toMatch(/HBDI|datenschutz\.hessen|Hessian/i);
      expect(blob).toMatch(/dpia|folgenabschätzung|art\.?\s*35/);
      expect(blob).toMatch(/33|34|breach|verletzung des schutzes/);
      expect(blob).toMatch(/ais|open.?banking|bank-import|bank import|psd2/);
      expect(blob).toMatch(/finapi gmbh/);
      expect(blob).toMatch(/banksapi technology gmbh/);
      expect(blob).toMatch(/etoro/);
      expect(blob).toMatch(/wealthapi/);
      expect(blob).toMatch(/sentry/);
      expect(blob).toMatch(/raw bank lines|rohbuchungen/);
      expect(blob).toMatch(
        /file import does not use an aisp|datei-import nutzt keinen aisp/,
      );
      expect(blob).toMatch(/westara-blind|westara-blinder/);
      expect(blob).toMatch(/typical data flow|typischer datenfluss/);
      expect(blob).toMatch(
        /household envelope|haushalts-umschlag|per-household key|schlüssel je haushalt/,
      );
      expect(blob).toMatch(
        /self-hosted \/ sovereign is the only non-access|self-hosted \/ sovereign ist das einzige nicht-zugriffs/,
      );
      expect(blob).toMatch(/vercel/);
      expect(blob).not.toMatch(/will be named|bevor sie angeboten/);
      expect(blob).not.toMatch(/zero-knowledge|zero knowledge/);
      expect(blob).not.toMatch(/cloud act immune|cloud-act/);
      expect(blob).not.toMatch(
        /we never store a full iban|wir speichern nie eine vollst/,
      );
      expect(blob).not.toMatch(
        /data never leaves germany|daten (verlassen|bleiben).{0,20}deutschland nie/,
      );
      expect(blob).toMatch(/disconnect|trennen/);
      expect(blob).toMatch(/optional wipe|optionale.?löschen/);
      expect(blob).not.toMatch(/bestapi/);
      expect(blob).toMatch(/nicht.*verkauf|do not sell|kein verkauf/);
      expect(blob).toMatch(/scc|standardvertrag|standard contractual/);
      expect(blob).toContain("legal@westara.io");
      expect(blob).toMatch(
        /optional notes|optionale hinweise|double opt-in|double-opt-in/,
      );
      expect(doc.sections.length).toBeGreaterThanOrEqual(18);
    }
  });

  it("states DE, EN, FR and RU encryption without at-rest or end-to-end claims", () => {
    const de = docBlob(marketingPrivacyCopy("de", op));
    const en = docBlob(marketingPrivacyCopy("en", op));
    const fr = docBlob(marketingPrivacyCopy("fr", op));
    const ru = docBlob(marketingPrivacyCopy("ru", op));
    expect(de).toContain(
      "Ihre Konto- und Finanzdaten werden bei der Übertragung per TLS verschlüsselt und bei unseren Hosting- und Datenbankanbietern verschlüsselt gespeichert. Die anonyme Reichweitenmessung (Umami) betreiben wir auf einem eigenen Server; sie enthält keine Konto- oder Finanzdaten.",
    );
    expect(en).toContain(
      "Your account and financial data is encrypted in transit using TLS and stored encrypted by our hosting and database providers. We run anonymous usage statistics (Umami) on our own server; they contain no account or financial data.",
    );
    expect(fr).toContain(
      "Vos données de compte et vos données financières sont chiffrées lors de leur transmission (TLS) et stockées de manière chiffrée chez nos prestataires d’hébergement et de base de données. Nous exploitons la mesure d’audience anonyme (Umami) sur notre propre serveur ; elle ne contient aucune donnée de compte ni donnée financière.",
    );
    expect(ru).toContain(
      "Данные вашего аккаунта и финансовые данные шифруются при передаче (TLS) и хранятся в зашифрованном виде у наших провайдеров хостинга и баз данных. Анонимную статистику посещений (Umami) мы ведём на собственном сервере; она не содержит данных аккаунта или финансовых данных.",
    );
    expect(de).toContain(
      "Westara ist so gebaut, dass Haushalts-Finanzdaten privat bleiben – andere Haushalte sehen Ihre Daten nicht, und wir verkaufen sie nie.",
    );
    expect(en).toContain(
      "stays private: other households can't see your data, and we never sell it.",
    );
    expect(fr).toContain(
      "Westara est conçu pour que les données financières du foyer restent privées : les autres foyers ne voient pas vos données et nous ne les vendons jamais.",
    );
    expect(ru).toContain(
      "Westara устроена так, чтобы финансовые данные дома оставались конфиденциальными: другие домохозяйства не видят ваши данные, и мы никогда их не продаём.",
    );
    expect(marketingPrivacyCopy("de", op).lead).not.toContain(
      "mandantengetrennter Speicherung",
    );
    expect(marketingPrivacyCopy("de", op).lead).not.toContain(
      "zu Werbezwecken",
    );
    expect(marketingPrivacyCopy("fr", op).lead).not.toContain(
      "stockage isolé par compte",
    );
    expect(marketingPrivacyCopy("ru", op).lead).not.toContain(
      "раздельное хранение по аккаунтам",
    );
    const forbidden = [
      "at rest",
      "at Rest",
      "au repos",
      "de bout en bout",
      "end-to-end",
      "в состоянии покоя",
      "сквозн",
    ];
    for (const blob of [de, en, fr, ru]) {
      for (const phrase of forbidden) {
        expect(blob, phrase).not.toContain(phrase);
      }
    }
  });

  it("names Google and Apple as SaaS processors and keeps sovereign off social login", () => {
    for (const locale of ["en", "de", "fr", "ru"] as const) {
      const doc = marketingPrivacyCopy(locale, op);
      const blob = docBlob(doc);
      expect(blob).toMatch(/Google LLC/);
      expect(blob).toMatch(/Apple Inc/);
      const sovereign = doc.sections.find((s) =>
        /sovereign|self-hosted|auto-héberg|суверен/i.test(s.heading),
      );
      expect(sovereign, locale).toBeTruthy();
      const sovereignText = `${sovereign?.body ?? ""}\n${(sovereign?.bullets ?? []).join("\n")}`;
      expect(sovereignText).not.toMatch(
        /Google LLC|Apple Inc|Sign in with Apple/i,
      );
    }
  });

  it("terms include withdrawal § 356, non-custody, export, renewal, VAT", () => {
    const de = marketingTermsCopy("de", op);
    const en = marketingTermsCopy("en", op);
    expect(de.sections.some((s) => /Widerruf/i.test(s.heading))).toBe(true);
    expect(en.sections.some((s) => /withdrawal/i.test(s.heading))).toBe(true);

    const deBlob = docBlob(de);
    const enBlob = docBlob(en);
    expect(deBlob).toMatch(/356\s*Abs\.\s*5|§\s*356/);
    expect(enBlob).toMatch(/356\(5\)|§\s*356/);
    // Product collects one combined control — AGB must not promise dual checkboxes.
    expect(deBlob.toLowerCase()).toMatch(/kombinierte|eine.*bestätigung/);
    expect(deBlob.toLowerCase()).not.toMatch(/getrennte.*bestätigung/);
    expect(enBlob.toLowerCase()).toMatch(/combined affirmative/);
    expect(enBlob.toLowerCase()).not.toMatch(/separate affirmative checkbox/);
    expect(deBlob.toLowerCase()).toMatch(
      /non-custody|nicht.?kustodial|private keys|private keys|verwahren keine/,
    );
    expect(enBlob.toLowerCase()).toMatch(
      /non-custody|private keys|do not custody/,
    );
    expect(deBlob.toLowerCase()).toMatch(/export|maschinenlesbar/);
    expect(enBlob.toLowerCase()).toMatch(/export|machine-readable/);
    expect(deBlob.toLowerCase()).toMatch(/automatisch|verlänger/);
    expect(enBlob.toLowerCase()).toMatch(
      /automatic renewal|renew automatically/,
    );
    expect(deBlob).toContain(
      "Jahresabonnements verlängern sich nach Ablauf der vereinbarten Laufzeit auf unbestimmte Zeit und sind dann jederzeit mit einer Frist von einem Monat kündbar; im Voraus gezahlte Entgelte für die Zeit nach Vertragsende erstatten wir anteilig.",
    );
    expect(enBlob).toMatch(/indefinite period/);
    expect(enBlob).toMatch(/one month's notice/);
    expect(deBlob).toContain(
      "Die Preise für neue Verträge sind auf der Tarifseite ausgewiesen und sind Endpreise. Als Kleinunternehmer im Sinne von § 19 UStG berechnen wir keine Umsatzsteuer und weisen daher keine Umsatzsteuer aus.",
    );
    expect(enBlob).toContain(
      "Prices for new contracts are shown on the plans page and are final prices. As a small business under Section 19 of the German VAT Act (UStG), we do not charge or show VAT.",
    );
    expect(deBlob).toContain(
      "Abrechnung und Zahlung erfolgen über Stripe (Karte).",
    );
    expect(enBlob).toContain("Billing runs through Stripe (card).");
    expect(deBlob.toLowerCase()).toMatch(/watch-only/);
    expect(enBlob.toLowerCase()).toMatch(/watch-only/);
    expect(deBlob.toLowerCase()).not.toMatch(/btcpay/);
    expect(enBlob.toLowerCase()).not.toMatch(/btcpay/);
    expect(deBlob.toLowerCase()).toMatch(/guthaben auf der nächsten rechnung/);
    expect(enBlob.toLowerCase()).toMatch(/credit on the next invoice/);
    expect(deBlob.toLowerCase()).toMatch(
      /erstattung auf das ursprüngliche zahlungsmittel/,
    );
    expect(enBlob.toLowerCase()).toMatch(
      /does not refund the original payment method/,
    );
    expect(deBlob.toLowerCase()).toMatch(
      /tarifwechsel.*kein widerruf|kein widerruf/,
    );
    expect(enBlob.toLowerCase()).toMatch(/not a withdrawal/);
    expect(deBlob.toLowerCase()).not.toMatch(/sobald diese rechnung beglichen/);
    expect(enBlob.toLowerCase()).not.toMatch(/when that invoice settles/);
    expect(deBlob.toLowerCase()).not.toMatch(
      /bitcoin-tarife verlängern sich nicht/,
    );
    expect(enBlob.toLowerCase()).not.toMatch(
      /bitcoin plans do not auto-charge/,
    );
    expect(de.sections.length).toBeGreaterThanOrEqual(15);
  });

  it("embeds operator identity in privacy controller section", () => {
    const de = marketingPrivacyCopy("de", op);
    expect(de.sections[0]?.body).toContain(op.operatorName);
    expect(de.sections[0]?.body).toContain("Mittelweg 26");
  });

  it("cookie consent copy is bilingual", () => {
    expect(marketingCookieConsentCopy("de").acceptAll).toBeTruthy();
    expect(marketingCookieConsentCopy("en").essentialOnly).toBeTruthy();
  });

  it("French legal body is native and covers the same legal anchors", () => {
    const privacy = marketingPrivacyCopy("fr", op);
    const terms = marketingTermsCopy("fr", op);
    const imprint = marketingImprintCopy("fr", op);
    const privacyBlob = docBlob(privacy);
    const termsBlob = docBlob(terms);

    expect(privacy.title).toMatch(/confidentialité/i);
    expect(privacy.lastUpdatedLabel).toBe("Mis à jour");
    expect(privacy.sections.length).toBeGreaterThanOrEqual(18);
    expect(privacy.sections[0]?.heading).toMatch(/Responsable/);
    expect(privacy.sections[0]?.body).toContain(op.operatorName);
    expect(privacyBlob.toLowerCase()).toMatch(/vercel|stripe|neon|xai/);
    expect(privacyBlob).toMatch(/automatiquement/);
    expect(privacyBlob).toMatch(/legal@westara\.io/);
    expect(privacyBlob).not.toMatch(/aucun transfert xAI/);
    expect(privacyBlob).not.toMatch(
      /seulement lorsque vous utilisez activement/,
    );
    expect(privacyBlob.toLowerCase()).not.toMatch(/btcpay/);
    expect(privacyBlob.toLowerCase()).toMatch(/finapi gmbh/);
    expect(privacyBlob.toLowerCase()).toMatch(/banksapi technology gmbh/);
    expect(privacyBlob.toLowerCase()).toMatch(/etoro/);
    expect(privacyBlob.toLowerCase()).toMatch(/wealthapi/);
    expect(privacyBlob.toLowerCase()).toMatch(/sentry/);
    expect(privacyBlob.toLowerCase()).toMatch(/écritures brutes/);
    expect(privacyBlob.toLowerCase()).toMatch(
      /n’utilise pas d’aisp|n'utilise pas d’aisp|sans lecteur agréé/,
    );
    expect(privacyBlob.toLowerCase()).not.toMatch(
      /seront nommés dans cette politique/,
    );
    expect(privacyBlob.toLowerCase()).not.toMatch(/zero-knowledge/);
    expect(privacyBlob).toMatch(/HBDI|datenschutz\.hessen/i);
    expect(privacyBlob).toMatch(/DPIA|art\.\s*35/i);
    expect(privacyBlob).toMatch(/TDDDG/);
    expect(privacyBlob.toLowerCase()).toMatch(/ne vendons pas|pas de vente/);
    expect(privacyBlob.toLowerCase()).toMatch(/scc|clauses contractuelles/);
    expect(privacy.footnote).toMatch(/mentions légales/i);

    expect(terms.title).toMatch(/Conditions/);
    expect(
      terms.sections.some((s) => /rétractation|withdrawal/i.test(s.heading)),
    ).toBe(true);
    expect(termsBlob).toMatch(/356/);
    expect(termsBlob.toLowerCase()).toMatch(/confirmation combinée|combined/);
    expect(termsBlob.toLowerCase()).toMatch(
      /non-custody|pas de garde|clés privées/,
    );
    expect(termsBlob.toLowerCase()).toMatch(/export|lisible par machine/);
    expect(termsBlob.toLowerCase()).toMatch(/renouvellement automatique/);
    expect(termsBlob).toContain(
      "Les prix des nouveaux contrats figurent sur la page des offres et sont des prix finaux. En tant que petite entreprise au sens du § 19 UStG, nous ne facturons pas de TVA et ne la faisons donc pas apparaître.",
    );
    expect(termsBlob.toLowerCase()).toMatch(/crédit sur la prochaine facture/);
    expect(termsBlob.toLowerCase()).toMatch(
      /ne rembourse pas le moyen de paiement/,
    );
    expect(termsBlob.toLowerCase()).toMatch(
      /n’est pas une rétractation|not a withdrawal/,
    );
    expect(termsBlob).toContain("La facturation passe par Stripe (carte).");
    expect(termsBlob.toLowerCase()).not.toMatch(/btcpay/);
    expect(termsBlob.toLowerCase()).not.toMatch(
      /lorsque cette facture est réglée/,
    );
    expect(termsBlob.toLowerCase()).not.toMatch(
      /ne se prélèvent pas automatiquement/,
    );
    expect(terms.sections.length).toBeGreaterThanOrEqual(15);

    expect(imprint.lead).toMatch(/DDG/);
    const imprintBlob = docBlob({
      lead: imprint.lead,
      sections: imprint.sections,
    });
    expect(imprintBlob).toMatch(/gesamtschuldnerisch/);
    expect(imprintBlob).toMatch(/MStV|18/);
    expect(imprintBlob).toMatch(/ODR|2025/);
  });

  it("Russian legal body is native and covers the same legal anchors", () => {
    const privacy = marketingPrivacyCopy("ru", op);
    const terms = marketingTermsCopy("ru", op);
    const imprint = marketingImprintCopy("ru", op);
    const privacyBlob = docBlob(privacy);
    const termsBlob = docBlob(terms);

    expect(privacy.title).toMatch(/конфиденциальности/i);
    expect(privacy.lastUpdatedLabel).toBe("Обновлено");
    expect(privacy.sections.length).toBeGreaterThanOrEqual(18);
    expect(privacy.sections[0]?.heading).toMatch(/Ответственный/);
    expect(privacy.sections[0]?.body).toContain(op.operatorName);
    expect(privacyBlob.toLowerCase()).toMatch(/vercel|stripe|neon|xai/);
    expect(privacyBlob.toLowerCase()).not.toMatch(/btcpay/);
    expect(privacyBlob.toLowerCase()).toMatch(/finapi gmbh/);
    expect(privacyBlob.toLowerCase()).toMatch(/banksapi technology gmbh/);
    expect(privacyBlob.toLowerCase()).toMatch(/etoro/);
    expect(privacyBlob.toLowerCase()).toMatch(/wealthapi/);
    expect(privacyBlob.toLowerCase()).toMatch(/sentry/);
    expect(privacyBlob.toLowerCase()).toMatch(/сырые проводки/);
    expect(privacyBlob.toLowerCase()).not.toMatch(/назовём в этой политике/);
    expect(privacyBlob).toMatch(/HBDI|datenschutz\.hessen/i);
    expect(privacyBlob).toMatch(/DPIA|ст\.\s*35|стат/i);
    expect(privacyBlob).toMatch(/TDDDG/);
    expect(privacyBlob.toLowerCase()).toMatch(/не продаём|нет продажи/);
    expect(privacyBlob.toLowerCase()).toMatch(/scc|стандартн/);
    expect(privacy.footnote).toMatch(/импрессум/i);
    expect(privacy.footnote).not.toMatch(/приоритет/i);
    expect(terms.footnote).not.toMatch(/приоритет/i);

    expect(terms.title).toMatch(/Условия/);
    expect(terms.sections.some((s) => /отказ/i.test(s.heading))).toBe(true);
    expect(termsBlob).toMatch(/356/);
    expect(termsBlob.toLowerCase()).toMatch(/комбинированн/);
    expect(termsBlob.toLowerCase()).not.toMatch(/отдельн.*чекбокс/);
    expect(termsBlob).toContain(
      "Цены для новых договоров указаны на странице тарифов и являются окончательными. Как малое предприятие в соответствии с § 19 UStG, мы не взимаем НДС и поэтому не указываем его.",
    );
    expect(termsBlob.toLowerCase()).toMatch(/кредит на следующем/);
    expect(termsBlob).toContain("Расчёт и оплата идут через Stripe (карта).");
    expect(termsBlob.toLowerCase()).toMatch(/watch-only/);
    expect(termsBlob.toLowerCase()).not.toMatch(/btcpay/);
    expect(terms.sections.length).toBeGreaterThanOrEqual(15);

    expect(imprint.lead).toMatch(/DDG/);
    expect(docBlob({ lead: imprint.lead, sections: imprint.sections })).toMatch(
      /солидарн|gesamtschuldnerisch/,
    );
  });

  it("translated legal bodies keep the same anchors as English", () => {
    const locales = ["da", "el", "es", "it", "nl", "pl", "pt"] as const;
    const agbPriceSentence = {
      da: "Priserne for nye aftaler står på abonnementssiden og er slutpriser. Som lille virksomhed i henhold til § 19 UStG opkræver vi ikke moms og angiver derfor ingen moms.",
      el: "Οι τιμές για νέες συμβάσεις αναγράφονται στη σελίδα πακέτων και είναι τελικές τιμές. Ως μικρή επιχείρηση κατά την έννοια του § 19 UStG, δεν χρεώνουμε ΦΠΑ και επομένως δεν τον αναγράφουμε.",
      es: "Los precios para contratos nuevos figuran en la página de tarifas y son precios finales. Como pequeña empresa en el sentido del § 19 UStG, no cobramos IVA y, por tanto, no lo desglosamos.",
      it: "I prezzi per i nuovi contratti figurano nella pagina delle tariffe e sono prezzi finali. In quanto piccola impresa ai sensi del § 19 UStG, non addebitiamo l’IVA e quindi non la indichiamo.",
      nl: "De prijzen voor nieuwe overeenkomsten staan op de tarievenpagina en zijn eindprijzen. Als kleine onderneming in de zin van § 19 UStG brengen wij geen btw in rekening en vermelden wij daarom geen btw.",
      pl: "Ceny dla nowych umów są na stronie pakietów i są cenami końcowymi. Jako mały przedsiębiorca w rozumieniu § 19 UStG nie naliczamy VAT i w związku z tym go nie wykazujemy.",
      pt: "Os preços para novos contratos figuram na página de tarifas e são preços finais. Como pequena empresa na aceção do § 19 UStG, não cobramos IVA e, por isso, não o discriminamos.",
    } as const;
    for (const locale of locales) {
      const privacy = marketingPrivacyCopy(locale, op);
      const terms = marketingTermsCopy(locale, op);
      const imprint = marketingImprintCopy(locale, op);
      const privacyBlob = docBlob(privacy);
      const termsBlob = docBlob(terms);
      expect(privacy.sections.length, locale).toBeGreaterThanOrEqual(18);
      expect(privacy.sections[0]?.body, locale).toContain(op.operatorName);
      expect(privacy.sections[0]?.heading, locale).not.toMatch(
        /^1\. Controller$/,
      );
      expect(privacyBlob.toLowerCase(), locale).not.toMatch(/btcpay/);
      expect(termsBlob.toLowerCase(), locale).not.toMatch(/btcpay/);
      expect(privacyBlob).toMatch(/finAPI GmbH/);
      expect(privacyBlob).toMatch(/BANKSapi Technology GmbH/);
      expect(privacyBlob).toMatch(/Google LLC/);
      expect(privacyBlob).toMatch(/Apple Inc/);
      expect(privacyBlob).toMatch(/HBDI/);
      expect(privacyBlob).toMatch(/datenschutz\.hessen/);
      expect(privacyBlob).toMatch(/TDDDG/);
      expect(privacyBlob).toMatch(/Sentry/);
      expect(privacyBlob.toLowerCase()).toMatch(/etoro/);
      expect(privacyBlob.toLowerCase()).toMatch(/wealthapi/);
      expect(privacyBlob.toLowerCase()).not.toMatch(/zero-knowledge/);
      const sovereign = privacy.sections.find((section) =>
        /self-hosted/i.test(section.heading),
      );
      expect(sovereign, locale).toBeTruthy();
      const sovereignText = `${sovereign?.body ?? ""}`;
      expect(sovereignText).not.toMatch(/Google LLC|Apple Inc/);
      expect(sovereignText).toMatch(/Docker/);
      expect(sovereignText).toMatch(/Start9/);
      expect(terms.sections.length, locale).toBeGreaterThanOrEqual(15);
      expect(termsBlob, locale).toContain(agbPriceSentence[locale]);
      expect(termsBlob).toMatch(/356/);
      expect(terms.sections[0]?.body, locale).toContain(op.operatorName);
      const imprintBlob = docBlob({
        lead: imprint.lead,
        sections: imprint.sections,
      });
      expect(imprint.lead, locale).toMatch(/DDG/);
      expect(imprintBlob).toMatch(/gesamtschuldnerisch/);
      expect(imprintBlob).toMatch(/MStV/);
      expect(imprintBlob).toMatch(/2025/);
      expect(getMarketingPrivacyCta(locale)).not.toMatch(/34/);
      expect(getMarketingPrivacyCta(locale)).not.toBe(
        "Start a free Solo trial — no credit card",
      );
    }
  });

  it("shows a phone and no VAT row when the operator sets them", () => {
    const withContact = resolveMarketingLegalOperator({
      phone: "+49 69 123456",
      vatId: "DE123456789",
    });
    for (const locale of ["da", "es", "nl", "pl"] as const) {
      const imprint = marketingImprintCopy(locale, withContact);
      expect(imprint, locale).not.toHaveProperty("vatDisplay");
      expect(JSON.stringify(imprint), locale).not.toContain("DE123456789");
      expect(imprint.phoneDisplay, locale).toBe("+49 69 123456");
      const privacy = marketingPrivacyCopy(locale, withContact);
      expect(privacy.sections[0]?.body, locale).toContain("+49 69 123456");
      expect(privacy.sections[0]?.body, locale).not.toContain("{{phone}}");
    }
    const unset = marketingPrivacyCopy("es", op);
    expect(unset.sections[0]?.body).not.toMatch(/Teléfono:|Phone:/);
  });

  it("lands MCP privacy Art. 9 and AGB Abs. (5) in DE and EN", () => {
    const dePrivacy = docBlob(marketingPrivacyCopy("de", op));
    const enPrivacy = docBlob(marketingPrivacyCopy("en", op));
    expect(dePrivacy).toContain("MCP-Schnittstelle für eigene KI-Tools");
    expect(dePrivacy).toContain(
      "Nach einer gesonderten, widerruflichen Einwilligung (Art. 9 Abs. 2 lit. a DSGVO) in der App können wir solche Daten für die von Ihnen freigegebenen KI-Clients übermitteln.",
    );
    expect(dePrivacy).toContain(
      "Die Einwilligung gilt in Version 1 nur für Ihre eigenen Konten; gemeinsame Konten bleiben ausgeblendet",
    );
    expect(dePrivacy).toContain(
      "Portemonnaie / Bargeld (Salden, Währung, letzte Aktivität)",
    );
    expect(dePrivacy).toContain(
      "Freitextnotizen und Belege gehören in dieser Fassung nicht dazu.",
    );
    expect(enPrivacy).toContain("MCP interface for your own AI tools");
    expect(enPrivacy).toContain(
      "After a separate, revocable consent (Art. 9(2)(a) GDPR) in the app, we may transmit such data to the AI clients you grant.",
    );
    expect(enPrivacy).toContain(
      "In version 1 the consent covers your own accounts only; joint accounts stay hidden until each co-account holder gives their own consent.",
    );
    expect(enPrivacy).toContain(
      "Portemonnaie / cash (balances, currency, last activity)",
    );
    expect(enPrivacy).toContain(
      "Free-text notes and receipts are not included in this version.",
    );

    const deTerms = marketingTermsCopy("de", op).sections.find(
      (section) => section.heading === "MCP-Schnittstelle",
    );
    expect(deTerms?.body).toContain(
      "(1) Die MCP-Schnittstelle ist eine optionale, unentgeltliche Zusatzfunktion",
    );
    expect(deTerms?.body).toContain(
      "(2) Ihren Zugangstoken müssen Sie geheim halten",
    );
    expect(deTerms?.body).toContain("Unsere Haftung nach Ziffer 13");
    expect(deTerms?.body).toContain(
      "(4) Umfang: eigene und gemeinsame Daten des Haushalts",
    );
    expect(deTerms?.body).toContain(
      "(5) Buchungen mit Bezug zu besonderen Kategorien im Sinne von Art. 9 DSGVO werden über die MCP-Schnittstelle standardmäßig ausgeblendet und nicht in Summen einbezogen.",
    );
    expect(deTerms?.body).toContain(
      "nur nach gesonderter Einwilligung in der App und — in der aktuellen Fassung — nur für Ihre eigenen Konten; gemeinsame Konten bleiben ausgeblendet.",
    );

    const enTerms = marketingTermsCopy("en", op).sections.find(
      (section) => section.heading === "MCP interface",
    );
    expect(enTerms?.body).toContain(
      "(1) The MCP interface is an optional, free extra feature",
    );
    expect(enTerms?.body).toContain("section 13");
    expect(enTerms?.body).toContain(
      "(4) Scope: your own and the household's joint data",
    );
    expect(enTerms?.body).toContain(
      "(5) Bookings relating to special categories under Art. 9 GDPR are hidden by default on the MCP interface and excluded from totals.",
    );
    expect(enTerms?.body).toContain(
      "only after separate in-app consent and — in the current version — only for your own accounts; joint accounts stay hidden.",
    );

    const frPrivacy = docBlob(marketingPrivacyCopy("fr", op));
    expect(frPrivacy).toContain("MCP interface for your own AI tools");
    expect(frPrivacy).not.toContain("MCP-Schnittstelle für eigene KI-Tools");
  });
});

describe("privacy trial button", () => {
  it("offers a free Solo trial without a day count", () => {
    expect(getMarketingPrivacyCta("en")).toMatch(/free/i);
    expect(getMarketingPrivacyCta("de")).toMatch(/kostenlos/i);
    expect(getMarketingPrivacyCta("en")).not.toMatch(/34/);
    expect(getMarketingPrivacyCta("de")).not.toMatch(/34/);
    expect(getMarketingPrivacyCta("fr")).toBe(getMarketingPrivacyCta("en"));
  });
});

describe("French updated stamp", () => {
  const version = DEFAULT_MARKETING_LEGAL_OPERATOR.policyVersion;
  const spaced = `Mis à jour${FRENCH_NARROW_NO_BREAK_SPACE}: ${version}`;

  it("puts a narrow no-break space before the colon on the label and the note", () => {
    expect(formatLegalUpdatedStamp("Mis à jour", version, "fr")).toBe(spaced);
    expect(formatLegalUpdatedStamp("Last updated", version, "en")).toBe(
      `Last updated: ${version}`,
    );
    expect(formatLegalUpdatedStamp("Stand", version, "de")).toBe(
      `Stand: ${version}`,
    );
    expect(
      marketingTermsCopy("fr", DEFAULT_MARKETING_LEGAL_OPERATOR).footnote,
    ).toContain(`${spaced}.`);
    expect(
      marketingPrivacyCopy("fr", DEFAULT_MARKETING_LEGAL_OPERATOR).footnote,
    ).toContain(`${spaced}.`);
    expect(
      marketingImprintCopy("fr", DEFAULT_MARKETING_LEGAL_OPERATOR)
        .lastUpdatedLabel,
    ).toBe("Mis à jour");
  });
});
