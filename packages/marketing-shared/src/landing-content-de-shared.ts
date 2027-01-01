/** German landing copy — du (marketing); legal texts stay Sie. Sparse flagship narrative. */

export const MARKETING_LANDING_DE = {
  hero: {
    /** Locale-parity / compact captions — homepage hero secondary is secondaryCta → /plans. */
    seeHowItWorks: "Morgenansicht ansehen",
    primaryCta: "Kostenlos starten",
    headerCta: "Kostenlos starten",
    secondaryCta: "Tarife ansehen",
    /**
     * Under the two hero CTAs. Empty: H1 + lead already name the job.
     * Solo/Familie-Test bleibt auf Tarife / Final CTA.
     */
    trialLine: "",
    /**
     * Micro-trust only — optional two-factor.
     * Not a second slogan (H1 owns the job). Start9 stays on Tarife.
     */
    microLine: "Optionale Zwei-Faktor-Anmeldung",
    /** Nur Nutzen — für Kompakt-Caption / Locale-Parity (nicht unter Hero-Karte). */
    mergeLine: "Eine klare Übersicht, bevor der Tag startet.",
    /**
     * Jobs unter dem Lead — what H1 does not already say.
     * Konten / Istwerte live in the subtitle body. No cancel-for-you, no “KI”.
     * Depot-Marken: Verbindungszeile, nicht Header, keine Partnerleiste.
     */
    proofPointsAria: "Was die Übersicht umfasst",
    proofPoints: [
      "Banken",
      "Broker",
      "Einnahmen & Ausgaben",
      "Handy & Desktop",
    ],
    depotLine: "eToro verbinden oder Broker-CSV importieren",
    depotAria:
      "eToro verbinden oder Broker-CSV importieren. Keine Partnerschaft mit den Brokern.",
  },
  /** Structural parity / compact captions — hero is text-first. */
  oneSystem: {
    title: "Deine Morgen-Übersicht",
    subtitle: "Anlagen, Bargeld und Budget — zusammen, bevor der Tag startet.",
    destinationMeta: "Alles an einem Ort",
  },
  /**
   * Act 2 — drei Aktivierungsschritte (id=how-it-works). Frozen Homepage-Copy.
   * Beantwortet „geht die Zahl ohne Projekt?“ — dann Schluss.
   * Anlagen / Haushalt nur als Captions der Produkt-Vorschau.
   */
  paths: {
    eyebrow: "Start",
    title: "Drei Schritte zur Morgenübersicht.",
    subtitle:
      "Kein Tabellenchaos, keine extra Banking-Apps.\nEinfach — immer zur Hand.",
    steps: [
      {
        title: "Kostenlos starten",
        body: "Westara anlegen und die E-Mail bestätigen.",
      },
      {
        title: "Konten verbinden",
        body: "Banken, Depots, Karten oder eToro sicher verknüpfen. Umsätze laufen automatisch ein und werden zugeordnet.",
      },
      {
        title: "Übersicht nutzen",
        body: "Die Morgenübersicht steht. Haushalt und Depot steuerst du danach — Kategorien, Daueraufträge, Budget, Berichte.",
      },
    ],
    proofLabel: "Anlagen und Haushalt — wann du willst",
    portfolio: {
      title: "Portfolio-Konsole",
      description: "Sieh die Mischung. Frag, warum sie sich bewegt.",
    },
    household: {
      title: "Haushalts-Konsole",
      description: "Jahresplan und Ist — klar für sich, mit oder ohne Depot.",
    },
    footnote: "Solo kostenlos testen, keine Karte zum Start.",
    /** Quiet text link under the steps — not a second gold CTA. */
    plansLink: "Preise ansehen",
    /**
     * Konsolenkarte in derselben #how-it-works-Act (kein zweites How-it-works).
     * Tarifwahl bleibt auf /plans. Hilfe trägt den Funktionsumfang.
     */
    consoleMap: {
      title: "Was in der Morgenübersicht steckt",
      subtitle: "Haushalt, Depot, Konten und Teilen — ein Bild am Morgen.",
      helpLink: "Mehr in der Hilfe",
      useLine:
        "Handy, Tablet und Desktop — dieselbe App, bereit zum Installieren.",
      useHelpItem: "start-install",
      chapters: [
        {
          id: "morning" as const,
          helpItem: "command-bridge",
          title: "Morgen-Übersicht",
          body: "Bargeld, Anlagen und Haushalt in einem Bild. Fokus auf Haushalt, Anlagen oder beides.",
        },
        {
          id: "accounts" as const,
          helpItem: "accounts-registry",
          title: "Konten",
          body: "Giro, Sparen, Bausparen, Karten und Darlehen — jedes Konto an seinem Platz. Datei-Import oder Live-Bank im bezahlten Tarif.",
        },
        {
          id: "household" as const,
          helpItem: "household-budget",
          title: "Haushalt",
          body: "Jahresplan neben den Istwerten. Kategorien und Regeln sortieren die Buchungen. Verträge und Abos mit Laufzeit und nächstem Termin.",
        },
        {
          id: "investments" as const,
          helpItem: "command-fleet",
          title: "Anlagen",
          body: "Aktien, ETFs und Bitcoin, den du selbst hältst. Sachwerte — Wohnung, Fahrzeug, Wertgegenstände — im gleichen Bild.",
        },
        {
          id: "import" as const,
          helpItem: "ais-file-or-live",
          title: "Import und Live-Bank",
          body: "CSV, CAMT, Broker-CSV und eToro in jedem Tarif, auch Kostenlos. Live-Bank auf Solo und Familie.",
        },
        {
          id: "share" as const,
          helpItem: "household-share",
          title: "Teilen",
          body: "Bis zu sechs Personen mit eigenem Login und gemeinsamer Morgen-Übersicht. Ich, Person oder Alle ist ein Filter. Jeder Zugang lässt sich mit Zwei-Faktor schützen.",
        },
      ],
    },
  },
  aiHelp: {
    sectionEyebrow: "KI",
    title: "Fragen statt raten.",
    subtitle:
      "KI erklärt Zahlen, die schon auf dem Schirm sind — wenn du fragst. Immer optional. Keine Beratung.",
    surface: {
      eyebrow: "Einblick",
      question: "Warum sind die Ausgaben diesen Monat gestiegen?",
      lines: [
        "Lebensmittel und Mobilität lagen über dem Plan.",
        "Einnahmen wie geplant — der Monat bleibt im Plus.",
        "Stelle bei Bedarf eine Folgefrage im Budget.",
      ],
      promptLabel: "Westara fragen…",
      promptHint: "z. B. Was kann ich kürzen, ohne den Plan zu gefährden?",
    },
    pillars: [
      {
        id: "explain",
        title: "Warum sich etwas bewegt hat",
        description:
          "Übersicht, Budget und Positionen — in Worten, wenn du fragst.",
      },
      {
        id: "sort",
        title: "Weniger von Hand sortieren",
        description:
          "Importe und Kategorien mit Hilfe — der Morgen bleibt der Morgen.",
      },
    ],
    footnote:
      "Keine Finanzberatung · du entscheidest, wann KI läuft · Solo & Familie für volle Hilfe",
  },
  privacyVault: {
    eyebrow: "Privatsphäre",
    title: "Hinter deinem Login.",
    subtitle: "Nur lesen. Keine Bank. Was du verbindest, bleibt bei dir.",
    pillars: [
      {
        id: "read-only",
        title: "Nur lesen",
        // Interim line (Legal L-46). At the finAPI launch gate the canon PIN/TAN
        // line (bank login and TANs go into finAPI's form, not Westara) replaces it.
        description:
          "finAPI (BaFin-AISP) spricht mit der Bank. Westara sieht keine PINs oder TANs. Bewegt kein Geld.",
      },
      {
        id: "eu",
        title: "Hinter deinem Login",
        description:
          "Hinter deinem Login. Andere Haushalte sehen deine Zahlen nie.",
      },
      {
        id: "your-data",
        title: "Deine Daten",
        description:
          "Gesamte Datenbank exportieren, wieder einspielen, Konto löschen — wann du willst.",
      },
    ],
    helpLink: "So schützen wir deine Daten",
    footnote:
      "Keine Finanzberatung. KI nur, wenn du sie einschaltest. Selbst hosten aus dem Quellcode: heute eine technische Einrichtung. Das einsatzbereite Docker-Image ist verfügbar.",
  },
  /** Structural parity with paths.steps — homepage folds into paths (id=how-it-works). */
  howItWorks: {
    title: "Drei Schritte zur Morgenübersicht.",
    subtitle:
      "Kein Tabellenchaos, keine extra Banking-Apps.\nEinfach — immer zur Hand.",
    steps: [
      {
        title: "Kostenlos starten",
        body: "Westara anlegen und die E-Mail bestätigen.",
      },
      {
        title: "Konten verbinden",
        body: "Banken, Depots, Karten oder eToro sicher verknüpfen. Umsätze laufen automatisch ein und werden zugeordnet.",
      },
      {
        title: "Übersicht nutzen",
        body: "Die Morgenübersicht steht. Haushalt und Depot steuerst du danach — Kategorien, Daueraufträge, Budget, Berichte.",
      },
    ],
  },
  socialProof: {
    title: "Fühl den Unterschied",
    subtitle: "Beispielszenarien — keine Kundenstimmen.",
    quotes: [
      {
        text: "Depot, Giro und Bitcoin in einer Morgen-Übersicht — ohne Tabelle. Endlich eine Zahl, der ich vertraue.",
        attribution: "Anlagen",
      },
      {
        text: "Nur das Haushaltsbudget. Jahresplan und Ist — in Worten, die wir schon nutzen. Der Monat bleibt führbar.",
        attribution: "Haushalt",
      },
      {
        text: "EUR-Gehalt, USD-Depot, etwas Bitcoin. Eine Basiswährung für den Morgen — dann kann der Tag beginnen.",
        attribution: "Mehrwährung",
      },
    ],
    trustLine: "Dein Login · keine Finanzberatung",
  },
  finalCta: {
    headline: "Volle Übersicht kostenlos testen.",
    trialLine: "",
    subtitle:
      "Solo-Test, keine Karte. Bankimport und KI sind im Test enthalten.",
    button: "Kostenlos testen",
    secondaryButton: "Tarife ansehen",
    trustLine: "Hinter deinem Login",
    plansLink: "Alle Tarife vergleichen",
  },
  jobs: {
    eyebrow: "Die Konsole",
    title: "Haushalt und Anlagen, in einem Durchgang",
    subtitle: "Wissen, wo dein Geld ist — und wohin es geht.",
    footnote:
      "Illustrative Zahlen — kein Musterdepot, keine Empfehlung. In der App deine Bücher.",
    items: [
      {
        id: "budget" as const,
        n: "01",
        kicker: "Haushalt",
        title: "Ein Jahresplan, den du hältst",
        body: "Plan und Ist in Worten, die du schon nutzt. Der Monat überrascht dich nicht.",
      },
      {
        id: "invest" as const,
        n: "02",
        kicker: "Anlagen",
        title: "Die Mischung sehen. Wissen, was sich bewegt.",
        body: "Über-Nacht-Bild in einer Hauswährung — keine Show.",
      },
      {
        id: "recurring" as const,
        n: "03",
        kicker: "Abos",
        title: "Sehen, was sich wiederholt",
        body: "Abos als Ausgaben, die du einplanst. Westara kündigt nicht für dich.",
      },
      {
        id: "categories" as const,
        n: "04",
        kicker: "Kategorien",
        title: "Zugeordnet, nicht von Hand sortiert",
        body: "Importe landen in einer Kategorie — der Morgen gilt dem Monat, nicht dem Blatt.",
      },
    ],
    wells: {
      budgetAria: "Beispiel Haushaltsplan und Ist",
      investAria: "Beispiel größte Positionen nach Gewicht",
      recurringAria: "Beispiel wiederkehrende Abos",
      categoriesAria: "Beispiel Ausgaben, zugeordnet zu Kategorien",
      monthly: "Monatlich",
      yearly: "Jährlich",
      recurring: [
        { id: "apple" as const, name: "Apple" },
        { id: "netflix" as const, name: "Netflix" },
        { id: "liability" as const, name: "Haftpflicht" },
      ],
      categories: [
        {
          id: "rewe" as const,
          merchant: "REWE",
          category: "Lebensmittel",
        },
        {
          id: "bahn" as const,
          merchant: "Deutsche Bahn",
          category: "Mobilität",
        },
        { id: "apple" as const, merchant: "Apple", category: "Abos" },
      ],
    },
  },
  features: {
    eyebrow: "Kontrolle",
    title: "Nicht Vermögen zeigen. Vermögen führen.",
    subtitle:
      "Die Seite verkauft keinen Lifestyle. Sie verkauft den Moment, in dem du weißt, wo du stehst.",
    items: [
      {
        n: "01",
        title: "Ein Blick statt fünf Apps",
        body: "Bank, Broker, Tabelle, Wallet — zusammen, damit du morgens entscheiden kannst.",
      },
      {
        n: "02",
        title: "Wissen, was sich bewegt hat",
        body: "Anlagen als Lagebild, nicht als Show. Was über Nacht passiert ist — klar.",
      },
      {
        n: "03",
        title: "Den Haushalt führen",
        body: "Plan und Ist in Worten, die du schon nutzt. Das Monat überrascht dich nicht.",
      },
      {
        n: "04",
        title: "Bitcoin im gleichen Bild",
        body: "Keine zweite Wahrheit in einer Extra-App. Eine Zahl, eine Basiswährung.",
      },
      {
        n: "05",
        title: "Fragen, statt raten",
        body: "KI erklärt deine Zahlen — wenn du willst. Du entscheidest. Keine Beratung.",
      },
      {
        n: "06",
        title: "Bleibt deines",
        body: "Export, Import, Self-Host.",
      },
    ],
  },
  consoles: {
    eyebrow: "Zwei Konsolen. Eine Übersicht.",
    title: "Führe Anlagen und Haushalt — getrennt oder zusammen",
    subtitle:
      "Starte, wo dein Leben gerade Druck macht. Die Übersicht verbindet beides, sobald du soweit bist.",
  },
  deviceStage: {
    badge: "Illustrativ · Livedaten in der App",
    clock: "09:41",
    today: "heute",
    phoneHint: "Größte Positionen",
    rail: ["Übersicht", "Konten", "Anlagen", "Ausgaben"],
    tabs: ["Übersicht", "Konten", "Anlagen", "Ausgaben"],
    carouselAria: "Vorschau der Morgenansicht",
    slides: {
      overview: { label: "Übersicht", section: "Vermögen nach Art" },
      household: { label: "Haushalt", section: "Dieser Monat" },
      holdings: { label: "Depot", section: "Grösste Positionen" },
      rows: {
        cash: "Konten",
        depot: "Depot",
        property: "Immobilie",
        btcShare: "davon Bitcoin",
      },
    },
    dashboard: {
      greeting: "Übersicht",
      netWorthLabel: "Vermögen",
      netWorthLink: "Vermögen ansehen",
      allocationLabel: "Allokation",
      slices: {
        etfs: "Aktien",
        stocks: "Bitcoin",
        bonds: "Bargeld",
        crypto: "Sonstiges",
      },
      cashFlowLabel: "Haushalts-Geldfluss",
      thisMonth: "Dieser Monat",
      inflow: "Rein",
      outflow: "Raus",
      recentActivity: "Letzte Aktivität",
      viewAll: "Alle Aktivitäten",
      cashWeeks: ["Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep"],
      activities: [
        { title: "Gehalt", meta: "Einnahmen", date: "1. Sep" },
        { title: "REWE", meta: "Lebensmittel", date: "9. Sep" },
        { title: "Apple", meta: "Abos", date: "8. Sep" },
      ],
    },
  },
  pricingTeaser: {
    eyebrow: "Preise",
    title: "Kostenlos starten.",
    subtitle:
      "Solo kostenlos testen, keine Karte. Danach bleibst du auf Free mit Limits — oder auf Solo.",
    free: {
      kicker: "Die Übersicht",
      label: "Free",
      price: "€0",
      body: "Morgenübersicht, Haushalt, Depot — eine Person. Ohne Bankimport, ohne KI.",
      cta: "Kostenlos starten",
    },
    solo: {
      kicker: "Volle Übersicht",
      label: "Solo",
      priceMain: "12,99 €/Monat",
      pricePeriod: "99 €/Jahr",
      body: "Bankimport, Kategorien, KI-Hilfe, Berichte — eine Person.",
      cta: "Kostenlos testen",
    },
    familyLine:
      "Familie: bis 6 Personen, eigene Logins, gemeinsame Morgen-Übersicht. Alle Tarife.",
    trust: "Keine Karte zum Start. Kündigen in der App.",
    plansLink: "Alle Tarife vergleichen",
  },
} as const;

export const MARKETING_BRAND_DE = {
  name: "Westara",
  softwareName: "Westara Software",
  /** Document title — home freeze (never bare name, never generic SaaS stack) */
  seoTitle:
    "Westara – Alle Banken und Broker in einem privaten Finanzüberblick",
  /** Meta / OG full line — not for footer under the wordmark */
  tagline: "Westara – Alle Banken und Broker in einem privaten Finanzüberblick",
  metaDescription:
    "Statt Konten bei mehreren Banken und Brokern in Excel zu führen: eine Übersicht mit täglichen Zahlen, automatisch.",
  /**
   * Hero-Eyebrow — Positionierung (kein Start9 / Geo).
   * SaaS + Deutschland in footerTagline. Self-Host in der Micro-Zeile.
   */
  badge: "Privater Finanzüberblick",
  /**
   * Homepage-H1 — eine Outcome-Zeile. Du nur hier (Ads-Stimme);
   * du (marketing); legal texts stay Sie.
   */
  headline: "Bring Klarheit in deine Finanzen.",
  /**
   * Hero-Lead + Body (`\n`). Schmerzfragen, dann Konten / Istwerte.
   */
  subtitle:
    "Konten bei verschiedenen Banken? Excel-Chaos für die Haushaltsübersicht?\nAlle Konten, Einnahmen und Ausgaben. Täglich aktuell, automatisch.",
  trustStrip: "Hinter deinem Login",
  /** Soft SaaS/geo under the footer brand lockup (also meta/tests). */
  footerTagline: "Software · Cloud\u00a0SaaS · Deutschland",
  /** Footer © endcap — `{year}` filled at render. Operator + city separate. */
  footerCopyright: "© {year} Westara",
  /** Benefit-first bottom CTA line on plans (not a feature inventory). */
  freePlanLine:
    "Kostenlos starten — eine klare Morgen-Übersicht für Portfolio, Bitcoin und Haushalt.",
  headerCta: "Kostenlos starten",
  signInCta: "Anmelden",
  /** Pre-footer — du (marketing); legal texts stay Sie. */
  alreadyHaveAccount: "Hast du schon einen Account?",
  seePlansCta: "Tarife ansehen",
  bullets: [
    "Bargeld, Depots und Bitcoin — eine Morgen-Übersicht in Westara Software",
    "Vermögen in einer Basiswährung — aktuelle Salden werden umgerechnet; Historie, Anschaffungskosten und Budgets behalten ihre ursprünglichen Beträge",
    "Importieren oder erfassen — deutsche SaaS führt Konten in deiner privaten Übersicht zusammen",
  ],
} as const;

export const MARKETING_NAV_LABELS_DE = {
  product: "Produkt",
  howItWorks: "So funktioniert's",
  security: "Sicherheit",
  pricing: "Preise",
  plans: "Tarife",
  help: "Hilfe",
  navAria: "Westara Software Marketing-Seite",
  footerAria: "Fußzeile",
  footerProductColumn: "Produkt",
  footerLegalColumn: "Rechtliches",
  /** First product-column link — not “Produkt” (column label). */
  footerHome: "Übersicht",
  footerBrand: "Presse-Kit",
  footerContact: "Kontakt",
  footerSecurity: "Sicherheit",
  privacy: "Privatsphäre",
  imprint: "Impressum",
  terms: "AGB",
  footerCancelContracts: "Verträge hier kündigen",
  cookieSettings: "Cookie-Einstellungen",
  language: "Sprache",
  languageSwitchTo: (code: string) => `Sprache wechseln zu ${code}`,
  languageMenuAria: (current: string) => `Sprache, ${current}`,
  languageListAria: "Sprache wählen",
  languageChangeFailed:
    "Sprache konnte nicht geändert werden. Erneut versuchen.",
  appLanguagesNote:
    "Westara Software ist in der App auf Englisch, Deutsch, Spanisch, Französisch, Italienisch, Portugiesisch, Niederländisch, Dänisch, Polnisch, Griechisch und Russisch verfügbar.",
  theme: "Darstellung",
  themeDark: "Nacht",
  themeLight: "Tag",
  themeSystem: "Auto",
  openMenu: "Menü öffnen",
  closeMenu: "Menü schließen",
  menuAria: "Seitenmenü",
  skipToContent: "Zum Inhalt springen",
  /** Footer utility — scroll to page top. */
  backToTop: "Nach oben",
  sourcesAria: "Kontoquellen",
  heatmapAria: "Beispiel-Entwicklung der Positionen",
} as const;

export const MARKETING_HELP_UI_DE = {
  searchPlaceholder: "Budget, Tarife, Privatsphäre…",
  searchAriaLabel: "Hilfeartikel durchsuchen",
  clearSearchAria: "Suche leeren",
  clearSearchLabel: "Leeren",
  resultsCount: (count: number) =>
    count === 1 ? "1 Treffer" : `${count} Treffer`,
  topicsSummary: (answers: number, topics: number) =>
    `${answers} Antworten · ${topics} Themen`,
  noMatchesTitle: "Keine Treffer",
  noMatchesHint: "Anderes Wort versuchen — oder ein Thema unten wählen.",
  resourcesHeading: "Weitere Hilfe & Kontakt",
  trustLine: "Hinter deinem Login",
  allTopicsLabel: "Alle",
  topicsNavAria: "Hilfethemen",
  suggestedQueries: [
    "Budget",
    "Import",
    "Privatsphäre",
    "Tarife",
    "KI",
  ] as const,
  copyAsMarkdown: "Als Markdown kopieren",
  copyCopied: "Kopiert — in deinen KI-Chat einfügen",
  copyFailed: "Kopieren nicht möglich",
  copyTopic: "Dieses Thema kopieren",
  copyLibrary: "Alle Anleitungen kopieren",
  copyPreamble:
    "Du beantwortest, wie Westara funktioniert. Nutze nur dieses Handbuch. Erfinde keine Funktionen.",
  relatedHeading: "Verwandte Anleitungen",
  copyCollection: "Thema",
  header: {
    eyebrow: "Hilfe",
    title: "Antworten für dein Geld",
    description:
      "Klar geschriebene Anleitungen zu Budget, Anlagen und Datenschutz. Ohne Anmeldung.",
    getStartedFree: "Kostenlos starten",
    signIn: "Anmelden",
  },
} as const;

export const MARKETING_ACCOUNT_SOURCE_CHIPS_DE = [
  "Bankgeld",
  "Depot",
  "BTC-ready",
] as const;

/** Full DE plans page — du (marketing register; legal texts stay Sie). */
export const MARKETING_PLANS_PAGE_DE = {
  eyebrow: "Preise",
  title: "Tarife im Überblick",
  /**
   * Ein Lead unter H1: gratis + Testzeit — kein „erweitern“ (Karten tragen das).
   * Trust = kurzer Whisper, nicht die volle Hero-Vertrauenszeile.
   */
  subtitle: "Solo kostenlos testen, danach Kostenlos mit Einschränkungen.",
  /** Canon-v1.4.1-Testzeile (nur Solo); leer = nicht gerendert. */
  trialLine:
    "Solo-Test: 34 Tage, ohne Karte, einmal pro neuem Haushalt. KI inklusive.",
  trustLine: "Hinter deinem Login",
  teaserLine: "Solo: Bank-Import und KI · Familie: Zugang teilen",
  comparisonTitle: "Tarifvergleich",
  comparisonIncluded: "Ja",
  comparisonNotIncluded: "-",
  /** Paid cells on rows that are not live yet. */
  comparisonComing: "Kommt bald",
  /** Paid cells on the bank-connection row. Visible text, not a check. */
  comparisonLimited: "eingeschränkt verfügbar",
  comparisonUnlimited: "Unbegrenzt",
  comparisonSolo: "Eine Person",
  comparisonMembers: (count: number) => `Bis zu ${count} Personen`,
  comparisonAiMessages: (count: number) => `${count} / Monat`,
  /** Use `{terms}` for the AGB/Terms link (plans page renders it as /terms). */
  footnote:
    "Endpreise. Gemäß § 19 UStG (Kleinunternehmerregelung) wird keine Umsatzsteuer berechnet. Heimserver-Versionen enthalten die volle App; Spenden sind optional. Bezahlte Tarife verwaltest du im Konto. Test, Tarifwechsel, Kündigung und Widerruf: siehe {terms}.",
  /** Kurzer Hook — Detail im Absatz (keine Doppelung). */
  sovereignLine: "Dieselbe volle App zu Hause — ohne Abo.",
  sovereignBlockTitle: "Eigener Server",
  sovereignBlockBody:
    "Selbst hosten aus dem Quellcode (technische Einrichtung). Das einsatzbereite Docker-Image ist verfügbar. Dieselbe volle App, ohne Abo-Schranke. Kein Air-Gap: Standard-Kurse rufen weiter Yahoo und CoinGecko, wenn die Box Clearnet hat; der Bankabruf (AIS) ist noch nicht allgemein verfügbar und würde Rohbuchungen mit dem AISP teilen. Optionale Spenden unterstützen das Projekt. Die Hilfe hat den ehrlichen Installationsweg.",
  sovereignLink: "So hostest du selbst",
  /** Kept for structured data / tests; not rendered on /plans (Hilfe owns Q&A). */
  faqTitle: "Häufige Fragen",
  /** Quiet link under lower stack → Help pricing article. */
  helpLink: "Weitere Antworten in der Hilfe",
  /** Quiet link under lower stack → homepage console map. */
  productMapLink: "Was in der Morgenübersicht steckt",
  /** On every tarif card — broker rails, not Open Banking. */
  brokerLine: "eToro und Broker-CSV-Import",
  ctaFree: "Solo kostenlos testen",
  ctaUpgrade: "Solo kostenlos testen, Solo später im Konto behalten",
  plans: [
    {
      slug: "free" as const,
      planId: "saas_free" as const,
      label: "Kostenlos",
      jobTitle: "Nach dem Test",
      priceFallback: "0 €",
      description:
        "Was nach dem Solo-Test bleibt — Portfolio, Haushaltsbudget und Export. Eingeschränkt, ohne Abbuchung.",
      badge: null as string | null,
      cta: "Solo kostenlos testen",
      includes: [
        "Morgen-Übersicht — Bargeld, Anlagen, Haushalt",
        "Haushaltsbudget & Istwerte",
        "Datei-Import ·\u00a0Export",
      ],
      notIncluded: "Ohne Live-Bankabruf und ohne KI",
      comingSoon: undefined as string | undefined,
      recommended: false,
    },
    {
      slug: "pro" as const,
      planId: "saas_pro" as const,
      label: "Solo",
      jobTitle: "Eine Person",
      priceFallback: "12,99 €/Mon. · 99 €/Jahr",
      /** vs 12× Monatspreis (≈36 % Ersparnis im Jahr). */
      yearlySavingsLabel: "36 % sparen im Jahr",
      description:
        "KI-Kategorien und Ask — nur für eine Person (ohne Einladungen).",
      badge: "Bank-Import & KI",
      cta: "Solo kostenlos testen",
      includes: [
        "Alles aus Kostenlos",
        "KI-Kategorien & KI-Chat (Ask)",
        "Jahresberichte",
      ],
      notIncluded: undefined as string | undefined,
      /** Shown muted with a "Kommt bald" chip — not a ✓ until live bank ships in prod. */
      comingSoon: "Live-Bankabruf (Open Banking)" as string | undefined,
      recommended: true,
    },
    {
      slug: "family" as const,
      planId: "saas_family" as const,
      label: "Familie",
      jobTitle: "Zugang mit anderen teilen",
      priceFallback: "17,99 €/Mon. · 139 €/Jahr",
      /** vs 12× Monatspreis (≈35,6 % Ersparnis im Jahr). */
      yearlySavingsLabel: "35 % sparen im Jahr",
      description:
        "Bis zu sechs Personen mit eigenem Login und gemeinsamer Morgen-Übersicht. Ich / Person / Alle ist ein Filter, kein gemeinsames Buch.",
      badge: "Geteilter Zugang",
      cta: "Familie wählen",
      includes: [
        "Alles aus Solo",
        "Personen einladen (bis 6)",
        "Gemeinsame Morgen-Übersicht",
        "Filter Ich / Person / Alle — kein gemeinsames Buch",
      ],
      notIncluded: undefined as string | undefined,
      comingSoon: undefined as string | undefined,
      recommended: false,
    },
  ],
  comparisonRows: [
    {
      id: "bank_open_banking" as const,
      label: "Bankabruf (nur lesend)",
    },
    {
      id: "budget_intelligence" as const,
      label: "Bank-Import mit KI",
    },
    {
      id: "max_ai_messages_month" as const,
      label: "KI-Credits / Monat",
    },
    { id: "max_symbols" as const, label: "Anlagen" },
    { id: "max_household_members" as const, label: "Personen" },
    {
      id: "household_invites" as const,
      label: "Gemeinsame Morgen-Übersicht",
    },
    {
      id: "two_factor" as const,
      label: "Zwei-Faktor-Login (Authenticator-App)",
    },
  ],
  faq: [
    {
      id: "optionalModules",
      question: "Brauche ich Portfolio und Haushaltsbudget?",
      answer:
        "Nein — nutze eins, beides, oder starte nur mit dem, was du brauchst. Die Morgen-Übersicht zeigt, was du eingerichtet hast, und wächst mit dir.",
    },
    {
      id: "missingOnFree",
      question: "Was fehlt im Kostenlos-Tarif?",
      answer:
        "Kein Live-Bankabruf, keine KI-Kategorien und keine KI-Chat-Hilfe. Morgen-Übersicht, Datei-Import (CSV/CAMT), Haushaltsbudget und Export bleiben nutzbar.",
    },
    {
      id: "multiCurrency",
      question: "Kann ich EUR, USD und andere Währungen mischen?",
      answer:
        "Ja. Du wählst eine Basiswährung: standardmäßig EUR, alternativ USD, CAD, GBP, CHF oder BTC. Aktuelle Salden in diesen Währungen werden für eine Vermögenszahl umgerechnet; Historie, Anschaffungskosten und Budgets behalten ihre ursprünglichen Beträge. Reine EUR-Portfolios verhalten sich wie bisher.",
    },
    {
      id: "bitcoin",
      question: "Unterstützt Westara Bitcoin?",
      answer:
        "Ja — Bitcoin ist fester Teil deines Vermögensbilds, kein Neben-Tab „Krypto“. Wallet- oder Börsenbestände erfassen, Live-Kurs und Anteil neben Bargeld und Aktien sehen — Schlüssel bleiben bei dir. Westara verwahrt kein Bitcoin.",
    },
    {
      id: "privacy",
      question: "Wer kann deine Finanzdaten sehen?",
      answer:
        "Nur du — mit deinem Login. Wir verkaufen deine Daten nicht. Deine Finanzdaten nutzen wir nicht für Werbung – auch nicht für Werbung Dritter. Produkt-News per E-Mail bekommst du nur, wenn du zustimmst. Bankabruf (nur lesend) – in den Tarifen Solo und Familie noch nicht allgemein verfügbar. Er wird nicht Westara-blind sein: der von der BaFin beaufsichtigte Kontoinformationsdienst (finAPI) wird die Rohbuchungen sehen. Andere Haushalte sehen deine Zahlen nie. Eingeladene Personen im Familien-Tarif sehen nur, was du freigibst. Wenn du Westara fragst, und automatisch bei einigen KI-Funktionen (z. B. beim Kategorisieren neuer Bankbuchungen oder für die tägliche Watchlist-Zusammenfassung), senden wir die dafür nötigen Daten an einen KI-Anbieter in den USA. Details stehen in unserer Datenschutzerklärung.",
    },
    {
      id: "proOrFamily",
      question: "Solo oder Familie — was passt zu mir?",
      answer:
        "Solo ist für eine Person: Bank-Import mit KI, KI-Chat-Hilfe und Jahresberichte — du nutzt es allein. Familie bringt bis zu 6 Personen mit eigenem Login und gemeinsamer Morgen-Übersicht — Partner, Mitbewohner, erwachsene Kinder oder andere Vertrauenspersonen. Ich / Person / Alle ist ein Filter, kein gemeinsames Buch.",
    },
    {
      id: "whenPaid",
      question: "Wann brauche ich einen bezahlten Tarif?",
      answer:
        "Du startest kostenlos. Wechsle den Tarif, wenn du Bank-Import mit KI, KI-Chat-Hilfe oder geteilten Zugang mit anderen brauchst. Solo: kostenlos testen — ohne Kreditkarte.",
    },
    {
      id: "trial",
      question: "Gibt es eine Testphase für bezahlte Tarife?",
      answer:
        "Ja, nur für Solo. 34 Tage Solo, ohne Karte, einmal pro neuem Haushalt. Familie hat keinen kostenlosen Test; zu Familie wechselst du im Konto, wann immer du so weit bist. Jederzeit im Konto kündbar.",
    },
    {
      id: "cancel",
      question: "Kann ich jederzeit kündigen?",
      answer:
        "Ja — jederzeit im Konto kündigen. Du kannst deine Daten immer herunterladen.",
    },
    {
      id: "sovereign",
      question: "Kann ich Westara selbst hosten?",
      answer:
        "Ja, selbst hosten aus dem Quellcode (technische Einrichtung). Das einsatzbereite Docker-Image ist verfügbar. Dieselbe volle App, kein Abo, keine Funktionsgrenzen; optionale Spenden unterstützen das Projekt. Verbindungen nach außen (Kurse, AIS, KI) sind optional; der Bankabruf (AIS) ist noch nicht allgemein verfügbar und würde die Rohbuchungen auch auf einem Heimserver mit dem AISP teilen. Cloud-SaaS bleibt für die meisten der einfachste Weg.",
    },
  ],
} as const;

export const MARKETING_GROK_PRIVACY_DE = {
  title: "Was Westara fragen sendet",
  summary:
    "Westara fragen ist ein KI-Chat, enthalten in Solo und Familie (nicht im Kostenlos-Tarif).",
  dpaLine:
    "Wenn du Westara fragst, und automatisch bei einigen KI-Funktionen (z. B. beim Kategorisieren neuer Bankbuchungen oder für die tägliche Watchlist-Zusammenfassung), senden wir die dafür nötigen Daten an einen KI-Anbieter in den USA. Details stehen in unserer Datenschutzerklärung.",
  bullets: [
    "Westara fragen nutzt Zahlen, die du schon siehst — Positionen, Ausgaben, Bargeld nach Kontoname. Schlüssel oder einen Tresor-Export gibt Westara nie in den Inhalt einer KI-Anfrage. Was du selbst eintippst oder einfügst, geht so an den KI-Anbieter, wie du es schreibst. Erkannte IBANs entfernen wir vorher; das gelingt nicht in jedem Fall",
    "Derselbe Filter Ich / Person / Alle wie auf deinen Geldseiten. Nichts wird ohne Bestätigung in deine Bücher geschrieben",
    "Eingebaute Tipps funktionieren auch ohne Chat oder bei Limit",
  ],
  footnote:
    "Keine Finanzberatung. Wenn du private Details in den Chat tippst, können spätere Nachrichten diese Details enthalten — Chat jederzeit leeren.",
} as const;
