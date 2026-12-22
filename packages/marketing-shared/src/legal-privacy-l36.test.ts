import { describe, expect, it } from "vitest";

import { audienceMeasurementCopy } from "./audience-measurement-shared";
import { marketingPrivacyCopy } from "./legal-content-shared";
import { MARKETING_LOCALES, type MarketingLocale } from "./locale-shared";

/** Cover table A1 (L-36). §8 last sentence, then the data-flow bullet. */
const A1: Record<MarketingLocale, readonly [string, string]> = {
  de: [
    "Westara fragen und die automatischen KI-Funktionen senden die für die jeweilige Aufgabe nötigen Daten an xAI.",
    "Westara fragen und automatische KI-Funktionen — die für die jeweilige Aufgabe nötigen Daten an xAI; Buchungstexte und Empfängernamen können enthalten sein",
  ],
  en: [
    "Ask Westara and the automatic AI features send the data each task needs to xAI.",
    "Ask Westara and automatic AI features — the data each task needs, to xAI; booking texts and payee names may be included",
  ],
  ru: [
    "Ask Westara и автоматические функции ИИ отправляют в xAI данные, нужные для конкретной задачи.",
    "Ask Westara и автоматические функции ИИ — данные, нужные для задачи, в xAI; могут входить тексты операций и имена получателей",
  ],
  es: [
    "Preguntar a Westara y las funciones automáticas de IA envían a xAI los datos que necesita cada tarea.",
    "Preguntar a Westara y funciones automáticas de IA — los datos que necesita cada tarea, a xAI; pueden incluirse textos de movimientos y nombres de beneficiarios",
  ],
  fr: [
    "Ask Westara et les fonctions d’IA automatiques envoient à xAI les données nécessaires à chaque tâche.",
    "Ask Westara et fonctions d’IA automatiques — les données nécessaires à chaque tâche, vers xAI ; les libellés d’écriture et les noms de bénéficiaires peuvent y figurer",
  ],
  it: [
    "Chiedi a Westara e le funzioni di IA automatiche inviano a xAI i dati necessari per ciascun compito.",
    "Chiedi a Westara e funzioni di IA automatiche — i dati necessari per ciascun compito, a xAI; possono essere inclusi testi delle registrazioni e nomi dei beneficiari",
  ],
  pt: [
    "Perguntar à Westara e as funções automáticas de IA enviam à xAI os dados necessários para cada tarefa.",
    "Perguntar à Westara e funções automáticas de IA — os dados necessários para cada tarefa, para a xAI; podem ser incluídos textos dos movimentos e nomes de beneficiários",
  ],
  nl: [
    "Vraag Westara en de automatische AI-functies sturen de gegevens die elke taak nodig heeft naar xAI.",
    "Vraag Westara en automatische AI-functies — de gegevens die elke taak nodig heeft, naar xAI; boekingsteksten en namen van begunstigden kunnen worden meegestuurd",
  ],
  da: [
    "Spørg Westara og de automatiske AI-funktioner sender de data, hver opgave kræver, til xAI.",
    "Spørg Westara og automatiske AI-funktioner — de data, hver opgave kræver, til xAI; posteringstekster og modtagernavne kan indgå",
  ],
  pl: [
    "Funkcja Zapytaj Westarę i automatyczne funkcje AI wysyłają do xAI dane potrzebne do danego zadania.",
    "Zapytaj Westarę i automatyczne funkcje AI — dane potrzebne do danego zadania, do xAI; mogą być zawarte opisy transakcji i nazwy odbiorców",
  ],
  el: [
    "Το Ρωτήστε τη Westara και οι αυτόματες λειτουργίες ΤΝ στέλνουν στην xAI τα δεδομένα που χρειάζεται κάθε εργασία.",
    "Ρωτήστε τη Westara και αυτόματες λειτουργίες ΤΝ — τα δεδομένα που χρειάζεται κάθε εργασία, προς την xAI· μπορεί να περιλαμβάνονται κείμενα κινήσεων και ονόματα δικαιούχων",
  ],
};

const FORBIDDEN = [
  "slice",
  "Ausschnitt",
  "срез",
  "recorte",
  "coupe limitée",
  "porzione limitata",
  "afgebakend stuk",
  "udsnit",
  "wycinek",
  "απόσπασμα",
  "primer importe",
] as const;

/** Old “AI is only optional” wording. Scoped to privacy §3 and §10. */
const OPTIONAL_AI = [
  "IA facultative",
  "IA opcional",
  "IA facoltativa",
  "optionele AI",
  "valgfri AI",
  "opcjonalnej",
  "προαιρετική ΤΝ",
] as const;

function privacyBlob(locale: MarketingLocale): string {
  const doc = marketingPrivacyCopy(locale);
  return doc.sections
    .map(
      (section) =>
        `${section.heading}\n${section.body}\n${(section.bullets ?? []).join("\n")}`,
    )
    .join("\n");
}

function numberedSection(locale: MarketingLocale, number: string): string {
  const doc = marketingPrivacyCopy(locale);
  const section = doc.sections.find((item) =>
    item.heading.startsWith(`${number}.`),
  );
  if (!section) throw new Error(`${locale} missing §${number}`);
  return `${section.heading}\n${section.body}\n${(section.bullets ?? []).join("\n")}`;
}

describe("privacy L-36 corrections", () => {
  it("uses the A1 sentence and data-flow bullet in every locale", () => {
    for (const locale of MARKETING_LOCALES) {
      const blob = privacyBlob(locale);
      const [sentence, bullet] = A1[locale];
      expect(blob, locale).toContain(sentence);
      expect(blob, locale).toContain(bullet);
    }
  });

  it("drops the banned excerpt words and keeps Inhaber in German only", () => {
    for (const locale of MARKETING_LOCALES) {
      const blob = privacyBlob(locale);
      for (const term of FORBIDDEN) {
        expect(blob, `${locale} ${term}`).not.toContain(term);
      }
      expect(blob, locale).not.toContain("Rechenzentrum");
      if (locale === "de") {
        expect(blob).toContain("Inhaber");
      } else {
        expect(blob, locale).not.toContain("Inhaber");
      }
      expect(audienceMeasurementCopy(locale).review).toBe("legal-signed");
    }
    expect(privacyBlob("fr")).not.toContain("The Hessian Commissioner");
    expect(privacyBlob("en")).toContain(
      "leftover IBANs / account holder / notes / payee",
    );
  });

  it("does not call AI optional-only in §3 or §10", () => {
    for (const locale of MARKETING_LOCALES) {
      const ai = `${numberedSection(locale, "3")}\n${numberedSection(locale, "10")}`;
      for (const phrase of OPTIONAL_AI) {
        expect(ai, `${locale} ${phrase}`).not.toContain(phrase);
      }
    }
  });
});

/** L-193: scoped account/financial encryption in §4. Danish bans the blanket phrase only. */
const L193_LOCALES = ["da", "el", "es", "it", "nl", "pl", "pt"] as const;

const L193: Record<
  (typeof L193_LOCALES)[number],
  { bullet: string; banned: string }
> = {
  da: {
    bullet:
      "Dine konto- og finansdata krypteres under overførsel (TLS) og gemmes krypteret hos vores hosting- og databaseudbydere. Den anonyme besøgsstatistik (Umami) driver vi på vores egen server; den indeholder ingen konto- eller finansdata.",
    banned: "under overførsel og ved lagring",
  },
  el: {
    bullet:
      "Τα δεδομένα του λογαριασμού σας και τα οικονομικά σας δεδομένα κρυπτογραφούνται κατά τη μεταφορά (TLS) και αποθηκεύονται κρυπτογραφημένα στους παρόχους φιλοξενίας και βάσεων δεδομένων μας. Τα ανώνυμα στατιστικά επισκεψιμότητας (Umami) τα λειτουργούμε σε δικό μας διακομιστή· δεν περιέχουν δεδομένα λογαριασμού ή οικονομικά δεδομένα.",
    banned: "σε κατάσταση ηρεμίας",
  },
  es: {
    bullet:
      "Sus datos de cuenta y sus datos financieros se cifran durante la transmisión (TLS) y se almacenan cifrados en nuestros proveedores de alojamiento y de bases de datos. La medición anónima de audiencia (Umami) la operamos en nuestro propio servidor; no contiene datos de cuenta ni datos financieros.",
    banned: "en reposo",
  },
  it: {
    bullet:
      "I Suoi dati dell'account e i Suoi dati finanziari sono cifrati durante la trasmissione (TLS) e archiviati in forma cifrata presso i nostri fornitori di hosting e di database. Le statistiche di utilizzo anonime (Umami) le gestiamo su un nostro server; non contengono dati dell'account né dati finanziari.",
    banned: "a riposo",
  },
  nl: {
    bullet:
      "Uw account- en financiële gegevens worden tijdens de overdracht versleuteld (TLS) en versleuteld opgeslagen bij onze hosting- en databaseproviders. De anonieme bezoekersstatistieken (Umami) draaien wij op onze eigen server; deze bevatten geen account- of financiële gegevens.",
    banned: "in rust",
  },
  pl: {
    bullet:
      "Dane Państwa konta i dane finansowe są szyfrowane podczas przesyłania (TLS) i przechowywane w formie zaszyfrowanej u naszych dostawców hostingu i baz danych. Anonimowe statystyki odwiedzin (Umami) prowadzimy na własnym serwerze; nie zawierają one danych konta ani danych finansowych.",
    banned: "w spoczynku",
  },
  pt: {
    bullet:
      "Os seus dados de conta e dados financeiros são encriptados durante a transmissão (TLS) e armazenados de forma encriptada nos nossos fornecedores de alojamento e de bases de dados. As estatísticas de utilização anónimas (Umami) são operadas por nós num servidor próprio; não contêm dados de conta nem dados financeiros.",
    banned: "em repouso",
  },
};

function privacyDocText(locale: (typeof L193_LOCALES)[number]): string {
  const doc = marketingPrivacyCopy(locale);
  return [
    doc.title,
    doc.lead,
    ...doc.sections.map(
      (section) =>
        `${section.heading}\n${section.body}\n${(section.bullets ?? []).join("\n")}`,
    ),
    doc.footnote,
  ].join("\n");
}

describe("privacy L-193 encryption scope", () => {
  it("pins the §4 sentence and drops blanket at-rest wording", () => {
    for (const locale of L193_LOCALES) {
      const doc = marketingPrivacyCopy(locale);
      const row = L193[locale];
      const section4 = doc.sections.find((section) =>
        section.heading.startsWith("4."),
      );
      expect(section4?.bullets?.[0], locale).toBe(row.bullet);
      expect(privacyDocText(locale), `${locale} ${row.banned}`).not.toContain(
        row.banned,
      );
    }
  });
});

/** L-195: intro says other households cannot see the data, and we never sell it. */
const L195_LOCALES = [
  "de",
  "da",
  "el",
  "es",
  "it",
  "nl",
  "pl",
  "pt",
  "fr",
  "ru",
] as const;

const L195: Record<
  (typeof L195_LOCALES)[number],
  { sentence: string; banned: readonly string[] }
> = {
  de: {
    sentence:
      "Westara ist so gebaut, dass Haushalts-Finanzdaten privat bleiben – andere Haushalte sehen Ihre Daten nicht, und wir verkaufen sie nie.",
    banned: ["mandantengetrennter Speicherung", "zu Werbezwecken"],
  },
  da: {
    sentence:
      "Westara er bygget, så husstandens finansielle data forbliver private – andre husstande kan ikke se dine data, og vi sælger dem aldrig.",
    banned: ["tenant-isoleret lagring", "aldrig solgt til reklame"],
  },
  el: {
    sentence:
      "Η Westara είναι σχεδιασμένη ώστε τα οικονομικά δεδομένα του νοικοκυριού να παραμένουν ιδιωτικά – άλλα νοικοκυριά δεν βλέπουν τα δεδομένα σας και δεν τα πουλάμε ποτέ.",
    banned: [
      "αποθήκευση απομονωμένη ανά λογαριασμό",
      "ποτέ πώληση για διαφήμιση",
    ],
  },
  es: {
    sentence:
      "Westara está construido para que los datos financieros del hogar sigan siendo privados: otros hogares no pueden ver sus datos y nunca los vendemos.",
    banned: [
      "almacenamiento aislado por cuenta",
      "nunca vendidos con fines publicitarios",
    ],
  },
  it: {
    sentence:
      "Westara è costruito perché i dati finanziari del nucleo familiare restino privati: altre famiglie non possono vedere i Suoi dati e non li vendiamo mai.",
    banned: [
      "archiviazione isolata per tenant",
      "mai venduti a fini pubblicitari",
    ],
  },
  nl: {
    sentence:
      "Westara is zo gebouwd dat financiële gegevens van het huishouden blijven privé – andere huishoudens kunnen uw gegevens niet zien en wij verkopen ze nooit.",
    banned: ["opslag geïsoleerd per tenant", "nooit verkocht voor reclame"],
  },
  pl: {
    sentence:
      "Westara jest zbudowana tak, aby dane finansowe gospodarstwa pozostały prywatne – inne gospodarstwa domowe nie widzą Państwa danych i nigdy ich nie sprzedajemy.",
    banned: [
      "przechowywanie z izolacją tenantów",
      "bez sprzedaży na cele reklamowe",
    ],
  },
  pt: {
    sentence:
      "A Westara é construída para que os dados financeiros do agregado permaneçam privados: outros agregados familiares não podem ver os seus dados e nunca os vendemos.",
    banned: [
      "armazenamento isolado por locatário",
      "nunca vendidos para publicidade",
    ],
  },
  fr: {
    sentence:
      "Westara est conçu pour que les données financières du foyer restent privées : les autres foyers ne voient pas vos données et nous ne les vendons jamais.",
    banned: [
      "stockage isolé par compte",
      "jamais vendues à des fins publicitaires",
    ],
  },
  ru: {
    sentence:
      "Westara устроена так, чтобы финансовые данные дома оставались конфиденциальными: другие домохозяйства не видят ваши данные, и мы никогда их не продаём.",
    banned: ["раздельное хранение по аккаунтам", "без продажи в рекламу"],
  },
};

describe("privacy L-195 intro isolation", () => {
  it("pins the intro sentence and drops the old unqualified isolation fragment", () => {
    for (const locale of L195_LOCALES) {
      const lead = marketingPrivacyCopy(locale).lead;
      const row = L195[locale];
      expect(lead, locale).toContain(row.sentence);
      for (const phrase of row.banned) {
        expect(lead, `${locale} ${phrase}`).not.toContain(phrase);
      }
    }
  });

  it("uses informal du/din in the Danish intro and the §4 bullet (L-195 formal withdrawn)", () => {
    const doc = marketingPrivacyCopy("da");
    const bullet =
      doc.sections.find((section) => section.heading.startsWith("4."))
        ?.bullets?.[0] ?? "";
    expect(doc.lead).toContain("dine data");
    expect(bullet).toContain("Dine konto-");
    expect(doc.lead).not.toMatch(/\b(De|Deres|Dem)\b/);
    expect(bullet).not.toMatch(/\b(De|Deres|Dem)\b/);
  });
});
