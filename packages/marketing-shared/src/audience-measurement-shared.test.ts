import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  AUDIENCE_MEASUREMENT_PENDING_LOCALES,
  appendAudienceMeasurement,
  audienceMeasurementCopy,
  UMAMI_COOKIE_DISTINCTION,
  UMAMI_PROCESSOR_NAME,
  websiteBodyWithOptOut,
} from "./audience-measurement-shared";
import { marketingPrivacyCopy } from "./legal-content-shared";
import { MARKETING_LOCALES, type MarketingLocale } from "./locale-shared";

/** Live rights-exercise heading, and the Art. 21 phrase inside the disclosure. */
const RIGHTS: Record<MarketingLocale, readonly [string, string]> = {
  de: ["Wahrnehmung der Rechte", "Ziffer 13"],
  en: ["Exercising your rights", "section 13"],
  ru: ["Как осуществить права", "разделе 13"],
  es: ["Ejercicio de sus derechos", "apartado 13"],
  fr: ["Exercice de vos droits", "section 13"],
  it: ["Esercizio dei Suoi diritti", "sezione 13"],
  pt: ["Exercício dos direitos", "secção 13"],
  nl: ["Uitoefening van uw rechten", "rubriek 13"],
  da: ["Udøvelse af dine rettigheder", "afsnit 13"],
  pl: ["Wykonywanie praw", "punkcie 13"],
  el: ["Άσκηση των δικαιωμάτων σας", "ενότητα 13"],
};

const RETENTION: Record<MarketingLocale, string> = {
  de: "unbegrenzt, bis zur Löschung der Instanz.",
  en: "indefinitely, until the instance is deleted.",
  ru: "бессрочно, до удаления экземпляра.",
  es: "indefinida, hasta la eliminación de la instancia.",
  fr: "illimitée, jusqu’à la suppression de l’instance.",
  it: "illimitata, fino alla cancellazione dell’istanza.",
  pt: "ilimitado, até à eliminação da instância.",
  nl: "onbeperkt, tot verwijdering van de instantie.",
  da: "ubegrænset, indtil instansen slettes.",
  pl: "bezterminowo, do usunięcia instancji.",
  el: "απεριόριστα, έως τη διαγραφή της εγκατάστασης.",
};

const NO_MEASUREMENT = [
  "Derzeit setzen wir keine Reichweitenmessung ein.",
  "We currently do not use audience measurement.",
  "Vi anvender i øjeblikket ingen publikumsmåling.",
  "Προς το παρόν δεν χρησιμοποιούμε μέτρηση επισκεψιμότητας.",
  "Actualmente no utilizamos medición de audiencia.",
  "Nous n'utilisons actuellement aucune mesure d'audience.",
  "Al momento non utilizziamo strumenti di misurazione dell'audience.",
  "Wij maken momenteel geen gebruik van bereikmeting.",
  "Obecnie nie stosujemy pomiaru zasięgu.",
  "Atualmente não utilizamos medição de audiência.",
  "В настоящее время мы не используем измерение аудитории.",
] as const;

const source = readFileSync(
  path.join(import.meta.dirname, "audience-measurement-shared.ts"),
  "utf8",
);

describe("audience measurement privacy block", () => {
  it("fills Legal DE, EN, and RU placeholders and keeps the opt-out words", () => {
    const de = audienceMeasurementCopy("de");
    const en = audienceMeasurementCopy("en");
    const ru = audienceMeasurementCopy("ru");

    expect(de.review).toBe("legal-signed");
    expect(en.review).toBe("legal-signed");
    expect(ru.review).toBe("legal-signed");

    for (const copy of [de, en, ru]) {
      expect(copy.websiteBody).toContain(UMAMI_PROCESSOR_NAME);
      expect(copy.websiteBody).toContain("Core Web Vitals");
      expect(copy.websiteBody).toContain("stats.westara.io");
      expect(copy.websiteBody).toContain("umami.disabled");
      expect(copy.websiteBody).not.toContain(copy.optOutLabel);
      expect(copy.websiteBody).not.toMatch(/\b24\b/);
      expect(copy.websiteBody).not.toMatch(
        /\[(Hoster|host|хостинг|24|Link|link|ссылка)/,
      );
    }

    expect(de.optOutLabel).toBe(
      "Reichweitenmessung in diesem Browser abschalten",
    );
    expect(en.optOutLabel).toBe(
      "Turn off audience measurement in this browser",
    );
    expect(ru.optOutLabel).toBe(
      "Отключить измерение посещаемости в этом браузере",
    );
    expect(de.websiteBody).toContain(
      "Für diese Messung setzen wir keine Cookies",
    );
    expect(en.websiteBody).toContain(
      "We do not use cookies for this measurement",
    );
    expect(ru.appHeading).toBe("Статистика использования в приложении");
  });

  it("states Start9, Hetzner, CWV, and indefinite retention in every locale", () => {
    expect(source).not.toContain("UMAMI_RETENTION_MONTHS");
    expect(source).not.toContain("Rechenzentrum");
    for (const locale of MARKETING_LOCALES) {
      const body = audienceMeasurementCopy(locale).websiteBody;
      expect(body, locale).toContain("Start9");
      expect(body, locale).toContain(UMAMI_PROCESSOR_NAME);
      expect(body, locale).toContain("Core Web Vitals");
      expect(body, locale).toContain("Do Not Track");
      expect(body, locale).toContain("Global Privacy Control");
      expect(body, locale).toContain("umami.disabled");
      expect(body, locale).toContain(RETENTION[locale]);
      expect(body, locale).not.toMatch(/\b24\b/);
      expect(body, locale).not.toContain("Rechenzentrum");
    }
  });

  it("marks every locale legal-signed", () => {
    expect(AUDIENCE_MEASUREMENT_PENDING_LOCALES).toEqual([]);
    const marks = source.match(/LEGAL-REVIEW-PENDING/g) ?? [];
    expect(marks).toHaveLength(0);
    for (const locale of MARKETING_LOCALES) {
      expect(audienceMeasurementCopy(locale).review).toBe("legal-signed");
    }
  });

  it("keeps the opt-out labels and does not repeat them inside the confirmations", () => {
    expect(audienceMeasurementCopy("en").offConfirm).toBe(
      "Audience measurement is now off in this browser.",
    );
    expect(audienceMeasurementCopy("en").onConfirm).toBe(
      "Audience measurement is back on in this browser.",
    );
    expect(audienceMeasurementCopy("de").offConfirm).toBe(
      "Die Reichweitenmessung ist in diesem Browser jetzt ausgeschaltet.",
    );
    expect(audienceMeasurementCopy("de").onConfirm).toBe(
      "Die Reichweitenmessung ist in diesem Browser wieder eingeschaltet.",
    );

    for (const locale of MARKETING_LOCALES) {
      const copy = audienceMeasurementCopy(locale);
      const shown = websiteBodyWithOptOut(copy);
      const at = shown.indexOf(copy.optOutLabel);
      expect(at).toBeGreaterThan(copy.websiteBody.length);
      expect(shown.indexOf(copy.optOutLabel, at + 1)).toBe(-1);
      for (const text of [copy.offConfirm, copy.onConfirm]) {
        expect(text).not.toContain("..");
        expect(text.toLowerCase()).not.toContain("clear your browser data");
        expect(text).not.toContain(copy.optOutLabel);
      }
    }
  });

  it("puts the disclosure in §6, the distinction in §9, and names live §13", () => {
    const doc = appendAudienceMeasurement(
      {
        sections: [
          { heading: "6. Hosting", body: "Keep" },
          { heading: "9. Cookies", body: "Store", bullets: ["Necessary"] },
        ],
      },
      "en",
    );
    expect(doc.sections.map((section) => section.heading)).toEqual([
      "6. Hosting",
      "9. Cookies",
      "Usage statistics in the app",
    ]);
    const hosting = doc.sections[0];
    expect(hosting?.body).toContain(
      "Audience measurement (Umami, self-hosted)",
    );
    expect(hosting?.body).toContain(
      "Turn off audience measurement in this browser",
    );
    expect(doc.sections[1]?.bullets).toContain(UMAMI_COOKIE_DISTINCTION.en);

    for (const locale of MARKETING_LOCALES) {
      const privacy = marketingPrivacyCopy(locale);
      const blob = privacy.sections
        .map(
          (section) =>
            `${section.heading}\n${section.body}\n${(section.bullets ?? []).join("\n")}`,
        )
        .join("\n");
      const [rightsHeading, rightsPhrase] = RIGHTS[locale];
      const rights = privacy.sections.find((section) =>
        section.heading.includes(rightsHeading),
      );
      expect(rights?.heading.startsWith("13."), locale).toBe(true);
      const section6 = privacy.sections.find((section) =>
        section.heading.startsWith("6."),
      );
      expect(section6?.body, locale).toContain(rightsPhrase);
      expect(section6?.body, locale).toContain(RETENTION[locale]);
      expect(section6?.body, locale).toContain(
        audienceMeasurementCopy(locale).optOutLabel,
      );
      const section9 = privacy.sections.find((section) =>
        section.heading.startsWith("9."),
      );
      expect(section9?.bullets, locale).toContain(
        UMAMI_COOKIE_DISTINCTION[locale],
      );
      expect(
        privacy.sections.some(
          (section) =>
            section.heading === audienceMeasurementCopy(locale).websiteHeading,
        ),
        locale,
      ).toBe(false);
      for (const phrase of NO_MEASUREMENT) {
        expect(blob, `${locale} ${phrase}`).not.toContain(phrase);
      }
      expect(blob, locale).not.toMatch(
        /UMAMI_RETENTION_MONTHS|24 Monate|24 months/,
      );
    }
  });
});
