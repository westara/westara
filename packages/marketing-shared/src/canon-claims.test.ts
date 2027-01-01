/**
 * Feature canon v1.4 guard (docs/marketing/feature-canon.md) across every
 * public surface the marketing package owns: /plans, homepage copy,
 * Help library + its rendered FAQPage JSON-LD, /plans JSON-LD, and the
 * self-host paragraph in the legal pages.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  buildHelpFaqSections,
  buildHelpResources,
  type HelpContentPayload,
} from "./help-content-shared";
import {
  marketingPrivacyCopy,
  marketingTermsCopy,
} from "./legal-content-shared";
import { MARKETING_LOCALES } from "./locale-shared";
import { MARKETING_LOCALE_CATALOG } from "./locales/catalog";
import {
  CANON_BANNED_CLAIM_PATTERNS,
  collectCanonHelpStrings,
  collectCanonMessageStrings,
  collectHelpCopyStrings,
  collectMarketingCopyStrings,
  findCanonBannedClaims,
  findEuStorageClaims,
  findHelpBannedClaims,
  findMarketingBannedClaims,
} from "./marketing-banned-claims-shared";
import {
  getMarketingBrand,
  getMarketingLanding,
  getMarketingPlansPage,
} from "./marketing-copy";
import { renderSecurityVisualHook } from "./phase2/security-visuals";
import {
  formatPricingComparisonCell,
  getPricingComparisonCell,
  pricingComparisonCellVisual,
} from "./pricing-comparison-shared";
import {
  buildMarketingHelpJsonLd,
  buildMarketingPlansJsonLd,
  marketingPlanOffersForJsonLd,
} from "./seo-shared";

const here = dirname(fileURLToPath(import.meta.url));
const contentRoot = resolve(here, "../content");
const HELP_LOCALES = [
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

function loadHelp(locale: string): HelpContentPayload {
  return JSON.parse(
    readFileSync(resolve(contentRoot, `help-${locale}.json`), "utf8"),
  ) as HelpContentPayload;
}

const FAMILY_WORD = /famil|οικογέν|gezin|rodzin|семь/iu;
const TRIAL_WORD =
  /trial|testen|test\b|prøv|δοκιμ|prueba|essai|prova|proef|prober|próbn|teste|пробн/iu;

describe("canon v1.4 — Help library", () => {
  it.each(HELP_LOCALES)("%s Help has no canon-banned claims", (locale) => {
    expect(
      findHelpBannedClaims(collectCanonHelpStrings(loadHelp(locale))),
    ).toEqual([]);
  });

  it.each(HELP_LOCALES)(
    "%s rendered /help FAQPage JSON-LD has no canon-banned claims",
    (locale) => {
      const raw = loadHelp(locale);
      const payload: HelpContentPayload = {
        sections: buildHelpFaqSections(raw, { surface: "marketing" }),
        resources: buildHelpResources(raw, { surface: "marketing" }),
      };
      const graph = buildMarketingHelpJsonLd({
        origin: "https://www.westara.io",
        payload,
      });
      expect(graph).not.toBeNull();
      const json = JSON.stringify(graph);
      expect(json).toContain("FAQPage");
      expect(findHelpBannedClaims(collectMarketingCopyStrings(graph))).toEqual(
        [],
      );
    },
  );

  it.each(HELP_LOCALES)(
    "%s Help names both AI credit allowances from plan data",
    (locale) => {
      const solo = getPricingComparisonCell(
        "saas_pro",
        "max_ai_messages_month",
      );
      const family = getPricingComparisonCell(
        "saas_family",
        "max_ai_messages_month",
      );
      const raw = loadHelp(locale);
      const item = raw.sections
        .flatMap((s) => s.items)
        .find((i) => i.id === "ai-limits");
      expect(item, locale).toBeDefined();
      if (solo.kind !== "quota" || family.kind !== "quota") throw new Error();
      expect(item?.answer).toContain(String(solo.value));
      expect(item?.answer).toContain(String(family.value));
    },
  );
});

describe("canon v1.4 — marketing pages", () => {
  it.each(MARKETING_LOCALES)(
    "%s /plans, homepage, and brand pass the canon list",
    (locale) => {
      const strings = [
        ...collectMarketingCopyStrings(
          MARKETING_LOCALE_CATALOG[locale].plansPage,
        ),
        ...collectMarketingCopyStrings(getMarketingLanding(locale)),
        ...collectMarketingCopyStrings(getMarketingBrand(locale)),
      ];
      expect(findCanonBannedClaims(strings)).toEqual([]);
      expect(findMarketingBannedClaims(strings)).toEqual([]);
    },
  );

  it.each(MARKETING_LOCALES)(
    "%s /plans JSON-LD passes the marketing claims list",
    (locale) => {
      const P = getMarketingPlansPage(locale);
      const brand = getMarketingBrand(locale);
      const origin = "https://www.westara.io";
      const graph = buildMarketingPlansJsonLd({
        origin,
        name: brand.softwareName,
        description: `${P.subtitle} ${brand.metaDescription}`,
        offers: marketingPlanOffersForJsonLd(origin).map((offer, index) => ({
          ...offer,
          name: P.plans[index]?.label ?? offer.name,
          description: P.plans[index]?.description ?? offer.description,
        })),
        faq: [],
        inLanguage: locale,
      });
      expect(
        findMarketingBannedClaims(collectMarketingCopyStrings(graph)),
      ).toEqual([]);
    },
  );

  it.each(MARKETING_LOCALES)(
    "%s /plans promises the free trial for Solo only (Family CTA has no trial wording)",
    (locale) => {
      const P = getMarketingPlansPage(locale);
      expect(P.subtitle, "subtitle").not.toMatch(FAMILY_WORD);
      expect(P.trialLine, "trialLine").not.toMatch(FAMILY_WORD);
      const whenPaid = P.faq.find((f) => f.id === "whenPaid")?.answer ?? "";
      for (const sentence of whenPaid.split(/(?<=[.!?])\s+/u)) {
        if (TRIAL_WORD.test(sentence)) {
          expect(sentence, "whenPaid").not.toMatch(FAMILY_WORD);
        }
      }
      const trial = P.faq.find((f) => f.id === "trial")?.answer ?? "";
      const firstSentence = trial
        .split(/(?<=[.!?—])\s+/u)
        .slice(0, 2)
        .join(" ");
      expect(firstSentence, "trial answer opener").not.toMatch(FAMILY_WORD);
      const family = P.plans.find((p) => p.slug === "family");
      const pro = P.plans.find((p) => p.slug === "pro");
      expect(family?.cta, "family cta").toMatch(
        /famil|famíl|famig|οικογέν|gezin|rodzin|семь/iu,
      );
      expect(family?.cta, "family cta").not.toMatch(TRIAL_WORD);
      expect(family?.cta, "family cta").not.toMatch(/Solo/);
      expect(family?.cta).not.toBe(pro?.cta);
    },
  );

  it.each(MARKETING_LOCALES)(
    "%s /plans shows the 34-day Solo trial line (no card, Solo only)",
    (locale) => {
      const P = getMarketingPlansPage(locale);
      expect(P.trialLine).toMatch(/34/);
      expect(P.trialLine).toMatch(/Solo/);
      expect(P.trialLine).not.toMatch(FAMILY_WORD);
    },
  );

  it.each(MARKETING_LOCALES)(
    "%s /plans shows investment caps 25 / 150 / unlimited from plan data",
    (locale) => {
      const P = getMarketingPlansPage(locale);
      expect(P.comparisonRows.map((r) => r.id)).toContain("max_symbols");
      const labels = {
        unlimited: P.comparisonUnlimited,
        solo: P.comparisonSolo,
        members: P.comparisonMembers,
        aiMessages: P.comparisonAiMessages,
        included: P.comparisonIncluded,
        notIncluded: P.comparisonNotIncluded,
      };
      const text = (plan: "saas_free" | "saas_pro" | "saas_family") =>
        formatPricingComparisonCell(
          "max_symbols",
          getPricingComparisonCell(plan, "max_symbols"),
          labels,
        );
      expect(text("saas_free")).toBe("25");
      expect(text("saas_pro")).toBe("150");
      expect(text("saas_family")).toBe(P.comparisonUnlimited);
    },
  );

  it.each(MARKETING_LOCALES)(
    "%s Family card does not sell a shared Overview (Me / person / All is a filter)",
    (locale) => {
      const P = getMarketingPlansPage(locale);
      const family = P.plans.find((p) => p.slug === "family");
      const text = [family?.description ?? "", ...(family?.includes ?? [])]
        .join(" ")
        .toLowerCase();
      expect(text).not.toMatch(
        /shared overview|gemeinsame übersicht|shared budget|gemeinsames budget/,
      );
    },
  );

  it.each(MARKETING_LOCALES)(
    "%s /plans links to self-host Help in the page language",
    (locale) => {
      const P = getMarketingPlansPage(locale);
      if (locale !== "en") expect(P.sovereignLink).not.toBe("How to self-host");
    },
  );

  it.each(MARKETING_LOCALES)(
    "%s comparison shows 200 / 300 AI credits from plan data",
    (locale) => {
      const P = getMarketingPlansPage(locale);
      const labels = {
        unlimited: P.comparisonUnlimited,
        solo: P.comparisonSolo,
        members: P.comparisonMembers,
        aiMessages: P.comparisonAiMessages,
        included: P.comparisonIncluded,
        notIncluded: P.comparisonNotIncluded,
      };
      const cell = (plan: "saas_free" | "saas_pro" | "saas_family") =>
        getPricingComparisonCell(plan, "max_ai_messages_month");
      expect(cell("saas_free")).toEqual({ kind: "quota", value: 0 });
      expect(cell("saas_pro")).toEqual({ kind: "quota", value: 200 });
      expect(cell("saas_family")).toEqual({ kind: "quota", value: 300 });
      expect(
        formatPricingComparisonCell(
          "max_ai_messages_month",
          cell("saas_pro"),
          labels,
        ),
      ).toContain("200");
      expect(
        formatPricingComparisonCell(
          "max_ai_messages_month",
          cell("saas_family"),
          labels,
        ),
      ).toContain("300");
    },
  );
});

describe("canon v1.6 — bank connection is limited availability, AI data line from Legal", () => {
  // Paid cells must not read as a plain check.
  it.each(MARKETING_LOCALES)(
    "%s /plans shows bank connection as limited availability, never ✓",
    (locale) => {
      const P = getMarketingPlansPage(locale);
      const pro = P.plans.find((p) => p.slug === "pro");
      expect(pro?.includes.join(" ")).not.toMatch(/Open Banking/);
      expect(pro?.comingSoon).toMatch(/Open Banking/);
      expect(P.comparisonComing.trim()).not.toBe("");
      if (locale !== "en") expect(P.comparisonComing).not.toBe("Coming");
      const labels = {
        unlimited: P.comparisonUnlimited,
        solo: P.comparisonSolo,
        members: P.comparisonMembers,
        aiMessages: P.comparisonAiMessages,
        included: P.comparisonIncluded,
        notIncluded: P.comparisonNotIncluded,
        coming: P.comparisonComing,
        limited: P.comparisonLimited,
      };
      for (const plan of ["saas_pro", "saas_family"] as const) {
        const cell = getPricingComparisonCell(plan, "bank_open_banking");
        expect(pricingComparisonCellVisual("bank_open_banking", cell)).toBe(
          "limited",
        );
        expect(
          formatPricingComparisonCell("bank_open_banking", cell, labels),
        ).toBe(P.comparisonLimited);
      }
      const free = getPricingComparisonCell("saas_free", "bank_open_banking");
      expect(pricingComparisonCellVisual("bank_open_banking", free)).toBe(
        "excluded",
      );
    },
  );

  const LEGAL_AI_LINE = {
    en: "When you use Ask Westara, and automatically for some AI features (e.g. sorting new bank transactions or the daily watchlist summary), we send the data needed for that task to an AI provider in the US. Details are in our privacy policy.",
    de: "Wenn du Westara fragst, und automatisch bei einigen KI-Funktionen (z. B. beim Kategorisieren neuer Bankbuchungen oder für die tägliche Watchlist-Zusammenfassung), senden wir die dafür nötigen Daten an einen KI-Anbieter in den USA. Details stehen in unserer Datenschutzerklärung.",
    ru: "Когда вы пользуетесь «Спросить Westara», а также автоматически при работе некоторых функций ИИ (например, при распределении новых банковских операций по категориям или для ежедневной сводки по списку наблюдения), мы отправляем данные, нужные для этой задачи, поставщику ИИ в США. Подробности — в нашей политике конфиденциальности.",
  } as const;

  it.each(["en", "de", "ru"] as const)(
    "%s Ask Westara privacy quotes the Legal AI data line exactly",
    (locale) => {
      const grok = MARKETING_LOCALE_CATALOG[locale].grokPrivacy;
      expect(grok.dpaLine).toBe(LEGAL_AI_LINE[locale]);
      const faq = getMarketingPlansPage(locale).faq.find(
        (f) => f.id === "privacy",
      );
      expect(faq?.answer.endsWith(LEGAL_AI_LINE[locale])).toBe(true);
    },
  );

  it.each(MARKETING_LOCALES)(
    "%s drops the unchecked AI lines (whole financial life / kept as a profile)",
    (locale) => {
      const grok = MARKETING_LOCALE_CATALOG[locale].grokPrivacy;
      const P = getMarketingPlansPage(locale);
      const text = [
        grok.summary,
        grok.dpaLine,
        ...grok.bullets,
        ...P.faq.map((f) => f.answer),
      ].join(" ");
      expect(text).not.toMatch(
        /whole financial life|as a profile|Finanzleben|als Profil|vie financière|vida financiera|vita finanziaria|financiële leven|życie finansowe|vida financeira|økonomiske liv|οικονομική σας ζωή|финансовую жизнь/iu,
      );
      // Every locale names the US AI provider and no storage location (C-02).
      expect(grok.dpaLine).toMatch(
        /\bUSA?\b|EE\. UU|États-Unis|Stati Uniti|\bEUA\b|\bVS\b|ΗΠΑ|США/u,
      );
      expect(findEuStorageClaims([text])).toEqual([]);
    },
  );
});

/**
 * C-02: EU hosting is on hold. No public copy says where the books are
 * stored, in any locale. Legal text (content/legal and the phase-2 `legal`
 * block) is exempt; Help keywords are search terms and are skipped.
 */
describe("C-02 — no EU storage or hosting claim in public copy", () => {
  const files = (readdirSync(contentRoot, { recursive: true }) as string[])
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => file.endsWith(".json") && !file.startsWith("legal/"))
    .sort();

  it("scans every content bundle", () => {
    for (const locale of MARKETING_LOCALES) {
      expect(files).toContain(`help-${locale}.json`);
      expect(files).toContain(`phase2/${locale}.json`);
    }
  });

  it.each(files)("content/%s", (file) => {
    const raw = JSON.parse(readFileSync(resolve(contentRoot, file), "utf8"));
    const { legal: _legal, ...copy } = raw as Record<string, unknown>;
    const scanned = file.startsWith("phase2/") ? copy : raw;
    expect(findEuStorageClaims(collectHelpCopyStrings(scanned))).toEqual([]);
  });

  it.each(MARKETING_LOCALES)("%s catalog and /security labels", (locale) => {
    const labels = ["2", "3", "4", "5", "6", "7", "8"].map((nr) =>
      renderSecurityVisualHook(nr, locale),
    );
    expect(labels[1]).not.toBe("");
    expect(
      findEuStorageClaims([
        ...collectMarketingCopyStrings(MARKETING_LOCALE_CATALOG[locale]),
        ...labels,
      ]),
    ).toEqual([]);
  });

  it.each([
    "Your books are stored in the EU.",
    "Your books are stored in Frankfurt (EU).",
    "Books stored in the EU",
    "Who can see your numbers, EU hosting, and export rights.",
    "EU storage & optional AI",
    "Encrypted · EU",
    "Encrypted. <em>In Frankfurt.</em>",
    "Deine Bücher speichern wir in der EU.",
    "Bücher in der EU",
    "Wer deine Zahlen sehen kann, Speicherung in der EU, und wie du exportierst.",
    "EU-Speicherung & optionale KI",
    "Gespeichert in Frankfurt (EU)",
    "Verschlüsselt. <em>In Frankfurt.</em>",
    "Vi opbevarer dine data i EU.",
    "Dit regnskab gemmes i EU.",
    "Dine data gemmer vi i EU.",
    "Hvem der kan se dine tal, hosting i EU og eksportrettigheder.",
    "Lagring i EU & valgfri AI",
    "Αποθηκεύουμε τα δεδομένα σας στην ΕΕ.",
    "Τα λογιστικά σας αρχεία αποθηκεύονται στην ΕΕ.",
    "Αποθήκευση στην ΕΕ & προαιρετική ΤΝ",
    "Φιλοξενείται στη Γερμανία",
    "Sus datos se almacenan en la UE.",
    "Su contabilidad se guarda en la UE.",
    "Quién puede ver sus cifras, alojamiento en la UE y derechos de exportación.",
    "Protegido en Alemania",
    "Vos données sont stockées dans l’UE.",
    "Tes données, nous les enregistrons dans l’UE.",
    "Qui peut voir vos chiffres, hébergement dans l’UE, et droits d’export.",
    "Stockage dans l’UE et IA en option",
    "Chiffré. <em>À Francfort.</em>",
    "I suoi dati sono conservati nell’UE.",
    "I suoi dati li registriamo nell’UE.",
    "Archiviazione nell’UE e IA facoltativa",
    "Uw gegevens worden opgeslagen in de EU.",
    "Uw administratie wordt in de EU bewaard.",
    "Je gegevens slaan we op in de EU.",
    "Twoje dane przechowujemy w UE.",
    "Twoje dane zapisujemy w UE.",
    "Kto widzi Państwa liczby, hosting w UE i prawo do eksportu.",
    "Guardamos os seus dados na UE.",
    "Quem pode ver os seus números, alojamento na UE, e direitos de exportação.",
    "Armazenamento na UE e IA opcional",
    "Ваши данные мы храним в ЕС.",
    "Ваша домашняя бухгалтерия хранится в ЕС.",
    "Кто видит ваши цифры, размещение в ЕС и право на экспорт.",
    "Зашифровано. <em>Во Франкфурте.</em>",
  ])("flags %s", (sample) => {
    expect(findEuStorageClaims([sample])).not.toEqual([]);
  });

  it.each([
    "It is built for households in Germany and the EU.",
    "Westara GbR, based in Frankfurt am Main",
    "The provider may store it, and it may be processed outside the EU.",
    "Der Anbieter kann sie speichern, und sie können außerhalb der EU verarbeitet werden.",
    "El proveedor puede almacenarlos y pueden procesarse fuera de la UE.",
    "Amazon bought in Frankfurt with a Frankfurt feed is Europe-listed.",
  ])("allows %s", (sample) => {
    expect(findEuStorageClaims([sample])).toEqual([]);
  });
});

describe("Bank connection is never presented as live in the plans FAQ", () => {
  it.each(MARKETING_LOCALES)("%s", (locale) => {
    const P = getMarketingPlansPage(locale);
    const text = [P.sovereignBlockBody, ...P.faq.map((f) => f.answer)].join(
      "\n",
    );
    expect(text).not.toMatch(
      /Live[ -]Open[ -]Banking|Живой Open Banking|(?:live|żywy|живой|ζωντανό)[ -]AIS|AIS (?:en vivo|en direct|in diretta|em direto)/iu,
    );
  });

  it("leads the finAPI disclosure with the C-13 line", () => {
    const privacy = (locale: "en" | "de" | "ru") =>
      getMarketingPlansPage(locale).faq.find((f) => f.id === "privacy")?.answer;
    expect(privacy("en")).toContain(
      "Bank connection (read-only) – not yet generally available on the Solo and Family plans. It will not be Westara-blind: the BaFin-supervised account-information provider (finAPI) will see raw bank lines.",
    );
    expect(privacy("de")).toContain(
      "Bankabruf (nur lesend) – in den Tarifen Solo und Familie noch nicht allgemein verfügbar. Er wird nicht Westara-blind sein: der von der BaFin beaufsichtigte Kontoinformationsdienst (finAPI) wird die Rohbuchungen sehen.",
    );
    expect(privacy("ru")).toContain(
      "Подключение к банку (только чтение) – в тарифах Solo и «Семья» пока не общедоступно. Оно не будет «Westara-слепым»",
    );
  });
});

describe("canon v1.4 — legal self-host paragraph", () => {
  // Legal is exempt from the vendor / region rules, but must not sell
  // self-host as ready on Start9 or Docker today.
  const SELF_HOST_IDS = new Set([
    "docker-today",
    "today-docker",
    "docker-from-source",
    "or-docker",
    "start9-docker-pair",
    "install-today",
    "docker-available-now",
  ]);
  const selfHost = CANON_BANNED_CLAIM_PATTERNS.filter((p) =>
    SELF_HOST_IDS.has(p.id),
  );
  it.each(MARKETING_LOCALES)("%s privacy + terms", (locale) => {
    const strings = [
      ...collectMarketingCopyStrings(marketingPrivacyCopy(locale)),
      ...collectMarketingCopyStrings(marketingTermsCopy(locale)),
    ];
    const hits = strings.flatMap((s) =>
      selfHost.filter((p) => p.pattern.test(s)).map((p) => `${p.id}: ${s}`),
    );
    expect(hits).toEqual([]);
  });
});

describe("canon v1.4 — IRR only in calculator copy", () => {
  it("allows IRR in the calculators namespace only", () => {
    const messages = {
      calculators: { investment: { irr: "Return on your money (IRR)" } },
      reports: { title: "Track your IRR" },
    };
    expect(findCanonBannedClaims(collectCanonMessageStrings(messages))).toEqual(
      ["roadmap-claim: …Track your IRR…"],
    );
    expect(
      findCanonBannedClaims(
        collectCanonMessageStrings({ calculators: messages.calculators }),
      ),
    ).toEqual([]);
  });

  it("allows IRR in the calculators Help section only", () => {
    const item = (id: string, answer: string) => ({
      id,
      question: "Q",
      answer,
      keywords: "irr",
    });
    const payload = {
      sections: [
        { id: "calculators", items: [item("calc", "IRR after the loan.")] },
        { id: "portfolio", items: [item("port", "Track your IRR.")] },
      ],
      resources: [],
    };
    const hits = findHelpBannedClaims(collectCanonHelpStrings(payload));
    expect(hits).toHaveLength(1);
    expect(hits[0]).toContain("Track your IRR");
  });

  it("keeps every other canon rule inside calculator copy", () => {
    const strings = collectCanonMessageStrings({
      calculators: {
        a: "Interner Zinsfuß",
        b: "Emergency access for your heirs",
        c: "Your data never leaves the EU.",
      },
    });
    expect(findCanonBannedClaims(strings)).toHaveLength(3);
  });
});

describe("canon v1.4 — guard catches each banned claim", () => {
  const banned = [
    "Your data never leaves the EU.",
    "Ihre Daten verlassen nie Deutschland.",
    "Deine Daten verlassen nie Deutschland.",
    "Vos données ne quittent jamais l’UE.",
    "Your accounts stay in the EU.",
    "Zero-knowledge encryption",
    "Staff cannot read your books.",
    "Unsere Mitarbeiter sehen Ihre Buchungen nicht.",
    "Unsere Mitarbeiter sehen deine Buchungen nicht.",
    "Сотрудники не видят ваши данные.",
    "Nothing is used for training.",
    "Never used to train models.",
    "Nie für KI-Training genutzt.",
    "IBKR coming soon",
    "Interactive Brokers — demnächst",
    "Docker today",
    "packaging in progress; Docker from source today",
    "Install today with Docker",
    "heute per Docker installieren",
    "Docker jetzt verfügbar",
    "Docker from source",
    "Docker aus dem Quellcode",
    "Start9 OS (or Docker)",
    "Start9 eller Docker",
    "Start9 i Docker",
    "Start9 / Docker",
    "Start9, Docker",
    "Start9 und Docker",
    "Docker or Start9",
    "Staff cannot see the box database.",
    "Personalet ser ikke boks-databasen.",
    "the only non-access promise",
    "Connect your Coinbase account",
    "Kraken sync",
    "Emergency access for your heirs",
    "Notfallzugang für Erben",
    "Track your IRR",
    "Document vault",
    "Everything converts into your home currency.",
    // Legal 1 Oct: unchecked AI claims.
    "a minimal slice for that question is sent to our AI provider",
    "never your whole financial life",
    "not kept as a profile",
    "nicht als Profil gespeichert",
    "nie Ihr ganzes Finanzleben",
    "nie dein ganzes Finanzleben",
    "jamais toute votre vie financière",
    "профиль не сохраняется",
    "Nichts wird zum Training genutzt.",
    "Your AI questions are not stored by the provider.",
  ];
  it.each(banned)("flags %s", (sample) => {
    expect(findCanonBannedClaims([sample])).not.toEqual([]);
  });

  const allowed = [
    "Self-host from source: technical setup today. A ready-to-run Docker image and the Start9 package are in progress.",
    "Selbst hosten aus dem Quellcode: heute eine technische Einrichtung. Ein einsatzbereites Docker-Image und das Start9-Paket sind in Arbeit.",
    "Αυτο-φιλοξενία από τον πηγαίο κώδικα: σήμερα τεχνική εγκατάσταση. Μια έτοιμη εικόνα Docker και Start9 σε εξέλιξη.",
    "Selvhosting fra kildekoden: teknisk opsætning i dag. Et klar-til-brug Docker-image og Start9-pakken er under udvikling.",
    "Własny hosting ze źródeł: dziś to konfiguracja techniczna. Gotowy obraz Docker i pakiet Start9 są w przygotowaniu.",
    "self-hosted from source (technical setup today; a ready-to-run Docker image and the Start9 package are in progress)",
    "Encrypted in transit and at rest.",
    "Помощь и обучение",
    "Optional — e.g. Kraken",
    "e.g. Kraken, Bitpanda, Coinbase",
    "Mitarbeiterkonten können sich so nicht selbst löschen.",
    "O que significa Eu / pessoa / Todos?",
    "eToro and IBKR Flex, when offered",
    "Not air-gap: live bank, prices, and AI need a network.",
    "When you use Ask Westara, and automatically for some AI features (e.g. sorting new bank transactions or the daily watchlist summary), we send the data needed for that task to an AI provider in the US. Details are in our privacy policy.",
    "Your financial life stays private",
    "A later fetch adds days inside that window that are not stored yet.",
  ];
  it.each(allowed)("allows %s", (sample) => {
    expect(findCanonBannedClaims([sample])).toEqual([]);
  });

  it("keeps never-leaves-eu inside one 80-character sentence", () => {
    const neverLeaves = CANON_BANNED_CLAIM_PATTERNS.find(
      (claim) => claim.id === "never-leaves-eu",
    )?.pattern;
    expect(neverLeaves).toBeDefined();
    if (!neverLeaves) return;
    expect(neverLeaves.test("Your data never leaves the EU.")).toBe(true);
    expect(neverLeaves.test("the EU never leaves")).toBe(true);
    expect(neverLeaves.test(`never leaves${" ".repeat(68)}EU`)).toBe(true);
    expect(neverLeaves.test(`never leaves${" ".repeat(69)}EU`)).toBe(false);
    expect(
      neverLeaves.test(`never${" ".repeat(70)}leaves${" ".repeat(70)}EU`),
    ).toBe(false);
    expect(neverLeaves.test("never leaves. the EU")).toBe(false);
    expect(neverLeaves.test("Your books are stored in Frankfurt (EU).")).toBe(
      false,
    );
  });
});
