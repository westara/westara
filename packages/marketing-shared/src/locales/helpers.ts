/**
 * Builders for locale bundles that include small format functions.
 * Keeps pure string catalogs serializable while preserving API shape.
 */

export type NavLabelStrings = {
  product: string;
  /** Locale parity — landing header no longer uses this. */
  howItWorks?: string;
  /** Locale parity — landing header uses `privacy`. */
  security?: string;
  /** Header: Pricing (`/plans`). Optional — falls back to plans. */
  pricing?: string;
  plans: string;
  help: string;
  navAria: string;
  footerAria: string;
  /** Footer product column heading — optional on older locale JSON. */
  footerProductColumn?: string;
  /** Footer legal column heading — optional on older locale JSON. */
  footerLegalColumn?: string;
  /**
   * First product-column link (home). Not the column label “Product”.
   * Optional on older locale JSON — falls back to stripped homeBack or product.
   */
  footerHome?: string;
  /** Footer Legal-column press kit link — optional on older locale JSON. */
  footerBrand?: string;
  /** Footer contact label before mailto — optional on older locale JSON. */
  footerContact?: string;
  /** Footer Security help link — optional on older locale JSON. */
  footerSecurity?: string;
  privacy: string;
  imprint: string;
  terms: string;
  /** Footer legal link to the public cancellation page. */
  footerCancelContracts?: string;
  cookieSettings: string;
  language: string;
  /** "{code}" placeholder */
  languageSwitchTo: string;
  /** "{current}" placeholder */
  languageMenuAria: string;
  languageListAria: string;
  /** Shown when locale cookie POST fails */
  languageChangeFailed: string;
  /**
   * When marketing locale is not an app UI language (only EN/DE in product).
   * Shown under the locale switcher for continuity.
   */
  appLanguagesNote: string;
  theme: string;
  themeDark: string;
  themeLight: string;
  themeSystem: string;
  openMenu: string;
  closeMenu: string;
  menuAria: string;
  skipToContent: string;
  /** Footer “back to top” — optional on older locale JSON. */
  backToTop?: string;
  sourcesAria: string;
  heatmapAria: string;
  /** e.g. "← Home" */
  homeBack: string;
  /** Comparison table first column */
  featureColumn: string;
};

export function buildNavLabels(s: NavLabelStrings) {
  return {
    product: s.product,
    howItWorks: s.howItWorks?.trim() || "How it works",
    security: s.security?.trim() || s.footerSecurity?.trim() || "Security",
    pricing: s.pricing?.trim() || s.plans,
    plans: s.plans,
    help: s.help,
    navAria: s.navAria,
    footerAria: s.footerAria,
    footerProductColumn:
      s.footerProductColumn?.trim() || s.product || "Product",
    footerLegalColumn: s.footerLegalColumn?.trim() || "Legal",
    footerHome:
      s.footerHome?.trim() || s.homeBack?.replace(/^←\s*/, "").trim() || "Home",
    footerBrand: s.footerBrand?.trim() || "Press kit",
    footerContact: s.footerContact?.trim() || "Contact",
    footerSecurity: s.footerSecurity?.trim() || "Security",
    privacy: s.privacy,
    imprint: s.imprint,
    terms: s.terms,
    footerCancelContracts:
      s.footerCancelContracts?.trim() || "Cancel contracts here",
    cookieSettings: s.cookieSettings,
    language: s.language,
    languageSwitchTo: (code: string) =>
      s.languageSwitchTo.replace("{code}", code),
    languageMenuAria: (current: string) =>
      s.languageMenuAria.replace("{current}", current),
    languageListAria: s.languageListAria,
    languageChangeFailed: s.languageChangeFailed,
    appLanguagesNote: s.appLanguagesNote,
    theme: s.theme,
    themeDark: s.themeDark,
    themeLight: s.themeLight,
    themeSystem: s.themeSystem,
    openMenu: s.openMenu,
    closeMenu: s.closeMenu,
    menuAria: s.menuAria,
    skipToContent: s.skipToContent,
    backToTop: s.backToTop?.trim() || "Back to top",
    sourcesAria: s.sourcesAria,
    heatmapAria: s.heatmapAria,
    homeBack: s.homeBack,
    featureColumn: s.featureColumn,
  } as const;
}

export type HelpUiStrings = {
  searchPlaceholder: string;
  searchAriaLabel: string;
  clearSearchAria: string;
  clearSearchLabel: string;
  resultOne: string;
  resultMany: string; // "{count}"
  topicsSummary: string; // "{answers}" "{topics}"
  noMatchesTitle: string;
  noMatchesHint: string;
  resourcesHeading: string;
  /** Short privacy/geo whisper under help H1. */
  trustLine?: string;
  allTopicsLabel?: string;
  topicsNavAria?: string;
  suggestedQueries?: string[];
  /** Copy Help as Markdown for an external AI chat. */
  copyAsMarkdown?: string;
  copyCopied?: string;
  copyFailed?: string;
  copyTopic?: string;
  copyLibrary?: string;
  copyPreamble?: string;
  relatedHeading?: string;
  copyCollection?: string;
  header: {
    eyebrow: string;
    title: string;
    description: string;
    getStartedFree: string;
    signIn: string;
  };
};

export function buildHelpUi(s: HelpUiStrings) {
  return {
    searchPlaceholder: s.searchPlaceholder,
    searchAriaLabel: s.searchAriaLabel,
    clearSearchAria: s.clearSearchAria,
    clearSearchLabel: s.clearSearchLabel,
    resultsCount: (count: number) =>
      count === 1
        ? s.resultOne
        : s.resultMany.replace("{count}", String(count)),
    topicsSummary: (answers: number, topics: number) =>
      s.topicsSummary
        .replace("{answers}", String(answers))
        .replace("{topics}", String(topics)),
    noMatchesTitle: s.noMatchesTitle,
    noMatchesHint: s.noMatchesHint,
    resourcesHeading: s.resourcesHeading,
    trustLine: s.trustLine?.trim() || "",
    allTopicsLabel: s.allTopicsLabel?.trim() || "All",
    topicsNavAria: s.topicsNavAria?.trim() || "Help topics",
    suggestedQueries: s.suggestedQueries?.length
      ? s.suggestedQueries
      : ["budget", "import", "privacy"],
    copyAsMarkdown: s.copyAsMarkdown?.trim() || "Copy as Markdown",
    copyCopied: s.copyCopied?.trim() || "Copied — paste into your AI chat",
    copyFailed: s.copyFailed?.trim() || "Could not copy",
    copyTopic: s.copyTopic?.trim() || "Copy this topic",
    copyLibrary: s.copyLibrary?.trim() || "Copy all guides",
    copyPreamble:
      s.copyPreamble?.trim() ||
      "You are answering how Westara works. Use only this manual. Do not invent features.",
    relatedHeading: s.relatedHeading?.trim() || "Related",
    copyCollection: s.copyCollection?.trim() || "Collection",
    header: s.header,
  } as const;
}

export type PlansPageStrings = {
  eyebrow: string;
  title: string;
  subtitle: string;
  trialLine: string;
  /**
   * Short privacy/geo whisper on plans intro (not the full hero trust strip).
   * Optional — falls back to a compact EN default when missing on a locale.
   */
  trustLine?: string;
  teaserLine: string;
  comparisonTitle: string;
  comparisonIncluded: string;
  comparisonNotIncluded: string;
  /** Paid cells on rows not live yet. Optional — EN fallback. */
  comparisonComing?: string;
  /** Visible text for the limited comparison cell. Optional — EN fallback. */
  comparisonLimited?: string;
  comparisonUnlimited: string;
  comparisonSolo: string;
  comparisonMembers: string; // "{count}"
  /** "{count}" — AI chat messages per month */
  comparisonAiMessages?: string;
  footnote: string;
  sovereignLine: string;
  sovereignBlockTitle: string;
  sovereignBlockBody: string;
  /** Optional — link to /self-host. */
  sovereignLink?: string;
  faqTitle: string;
  /** Optional — link to Help (plans page no longer renders full FAQ). */
  helpLink?: string;
  /** Quiet link from /plans to homepage console map (`/#how-it-works`). */
  productMapLink?: string;
  /** eToro + broker CSV on every tarif card. Optional on older locale JSON. */
  brokerLine?: string;
  ctaFree: string;
  ctaUpgrade: string;
  plans: Array<{
    slug: "free" | "pro" | "family";
    planId: "saas_free" | "saas_pro" | "saas_family";
    label: string;
    jobTitle: string;
    priceFallback: string;
    /** Yearly vs monthly list (paid plans only) — matte gold chip. */
    yearlySavingsLabel?: string | null;
    description: string;
    badge: string | null;
    cta: string;
    includes: string[];
    notIncluded?: string;
    /** Feature listed muted with the comparisonComing chip (not a ✓ yet). */
    comingSoon?: string;
    recommended: boolean;
  }>;
  comparisonRows: Array<{
    id:
      | "bank_open_banking"
      | "budget_intelligence"
      | "max_ai_messages_month"
      | "max_household_members"
      | "household_invites"
      | "two_factor";
    label: string;
  }>;
  faq: Array<{ id: string; question: string; answer: string }>;
};

export function buildPlansPage(s: PlansPageStrings) {
  return {
    eyebrow: s.eyebrow,
    title: s.title,
    subtitle: s.subtitle,
    trialLine: s.trialLine,
    trustLine: s.trustLine?.trim() || "",
    teaserLine: s.teaserLine,
    comparisonTitle: s.comparisonTitle,
    comparisonIncluded: s.comparisonIncluded,
    comparisonNotIncluded: s.comparisonNotIncluded,
    comparisonComing: s.comparisonComing?.trim() || "Coming",
    comparisonLimited: s.comparisonLimited?.trim() || "Limited availability",
    comparisonUnlimited: s.comparisonUnlimited,
    comparisonSolo: s.comparisonSolo,
    comparisonMembers: (count: number) =>
      s.comparisonMembers.replace("{count}", String(count)),
    comparisonAiMessages: (count: number) =>
      (s.comparisonAiMessages ?? "{count} / month").replace(
        "{count}",
        String(count),
      ),
    footnote: s.footnote,
    sovereignLine: s.sovereignLine,
    sovereignBlockTitle: s.sovereignBlockTitle,
    sovereignBlockBody: s.sovereignBlockBody,
    sovereignLink: s.sovereignLink?.trim() || "How to self-host",
    faqTitle: s.faqTitle,
    helpLink: s.helpLink?.trim() || "More answers in Help",
    productMapLink: s.productMapLink?.trim() || "What's in the morning picture",
    brokerLine: s.brokerLine?.trim() || "eToro and broker CSV import",
    ctaFree: s.ctaFree,
    ctaUpgrade: s.ctaUpgrade,
    plans: s.plans.map((p) => ({
      slug: p.slug,
      planId: p.planId,
      label: p.label,
      jobTitle: p.jobTitle,
      priceFallback: p.priceFallback,
      yearlySavingsLabel: p.yearlySavingsLabel ?? null,
      description: p.description,
      badge: p.badge,
      cta: p.cta,
      includes: p.includes,
      notIncluded: p.notIncluded,
      comingSoon: p.comingSoon,
      recommended: p.recommended,
    })),
    comparisonRows: s.comparisonRows,
    faq: s.faq,
  } as const;
}

export type HouseholdPreviewStrings = {
  eyebrow: string;
  title: string;
  subtitle: string;
  caption: string;
  ariaLabel: string;
  planUsedAria: string; // "{label}"
  categoriesTitle: string;
  kpis: {
    income: string;
    spent: string;
    net: string;
    planUsed: string;
    /** Short label before planned amount under KPI values. */
    planned: string;
  };
  mood: {
    title: string;
    message: string;
  };
  categories: {
    rent: string;
    groceries: string;
    transport: string;
    childcare: string;
  };
};

export function buildHouseholdPreview(s: HouseholdPreviewStrings) {
  return {
    eyebrow: s.eyebrow,
    title: s.title,
    subtitle: s.subtitle,
    caption: s.caption,
    ariaLabel: s.ariaLabel,
    planUsedAria: (label: string) => s.planUsedAria.replace("{label}", label),
    categoriesTitle: s.categoriesTitle,
    kpis: s.kpis,
    mood: s.mood,
    categories: s.categories,
  } as const;
}

export type BridgePreviewStrings = {
  eyebrow: string;
  title: string;
  subtitle: string;
  heroMergedCaption: string;
  ariaLabel: string;
  heatmapAria: string;
  sourcesAria: string;
  allocationAria: string;
  homeCurrencyBadge: string;
  totalLabel: string;
  netWorth: string;
  equities: string;
  cash: string;
  bitcoin: string;
  holdingsEyebrow: string;
  holdingsTitle: string;
  holdingsSubtitle: string;
  holdingsAria: string;
  /** Residual “Other” bar label — optional on older locale JSON. */
  holdingsOther?: string;
  allocation: {
    equity: string;
    us_equity: string;
    eu_equity: string;
    bitcoin: string;
    cash: string;
  };
};

export function buildBridgePreview(s: BridgePreviewStrings) {
  return {
    eyebrow: s.eyebrow,
    title: s.title,
    subtitle: s.subtitle,
    heroMergedCaption: s.heroMergedCaption,
    ariaLabel: s.ariaLabel,
    heatmapAria: s.heatmapAria,
    sourcesAria: s.sourcesAria,
    allocationAria: s.allocationAria,
    homeCurrencyBadge: s.homeCurrencyBadge,
    totalLabel: s.totalLabel,
    netWorth: s.netWorth,
    equities: s.equities,
    cash: s.cash,
    bitcoin: s.bitcoin,
    holdingsEyebrow: s.holdingsEyebrow,
    holdingsTitle: s.holdingsTitle,
    holdingsSubtitle: s.holdingsSubtitle,
    holdingsAria: s.holdingsAria,
    holdingsOther: s.holdingsOther?.trim() || "Other",
    allocation: s.allocation,
  } as const;
}

export type CookieConsentStrings = {
  title: string;
  body: string;
  acceptAll: string;
  essentialOnly: string;
  privacyLink: string;
  settingsLink: string;
  ariaLabel: string;
};

export type ImprintChromeStrings = {
  title: string;
  lead: string;
  labels: {
    service: string;
    operator: string;
    legalForm: string;
    partners: string;
    address: string;
    email: string;
    phone: string;
    jurisdiction: string;
    contact: string;
    /** § 18 Abs. 2 MStV content responsibility */
    contentResponsibility: string;
    /** GbR joint-and-several liability heading */
    jointLiability: string;
    /** ODR / consumer arbitration heading */
    disputeResolution: string;
  };
  /**
   * Legacy imprint chrome when phone was pending. Public pages now omit
   * the phone row when unset — do not invent a number.
   */
  phonePending: string;
  lastUpdatedLabel: string;
  footnote: string;
};

export type BrandStrings = {
  /** Header wordmark — "Westara" only, never "Westara SaaS" / "Westara Software". */
  name: string;
  /**
   * Product entity for titles/schema (e.g. "Westara Software").
   * Optional on older locale JSON — EN defaults fill gaps.
   */
  softwareName?: string;
  /** Full document title with SaaS + geo signal. */
  seoTitle?: string;
  tagline: string;
  /** Meta description with software + Germany context. */
  metaDescription?: string;
  badge: string;
  headline: string;
  subtitle: string;
  trustStrip: string;
  footerTagline: string;
  /** Dust footer © line — `{year}` filled at render. Optional on older JSON. */
  footerCopyright?: string;
  freePlanLine: string;
  headerCta: string;
  signInCta: string;
  /** Pre-footer “already have an account?” — optional on older locale JSON. */
  alreadyHaveAccount?: string;
  seePlansCta: string;
  bullets: readonly [string, string, string] | [string, string, string];
};

/** Normalized brand with required SEO entity fields (never bare name alone). */
export type NormalizedBrandStrings = BrandStrings & {
  softwareName: string;
  seoTitle: string;
  metaDescription: string;
  alreadyHaveAccount: string;
  footerCopyright: string;
};

/** Fill SEO entity fields when locale JSON only has legacy brand keys. */
export function normalizeBrandStrings(
  brand: BrandStrings,
  fallback: BrandStrings,
): NormalizedBrandStrings {
  return {
    ...brand,
    softwareName:
      brand.softwareName?.trim() || fallback.softwareName || "Westara Software",
    seoTitle:
      brand.seoTitle?.trim() ||
      fallback.seoTitle ||
      brand.tagline ||
      fallback.tagline,
    metaDescription:
      brand.metaDescription?.trim() ||
      fallback.metaDescription ||
      `${brand.headline} ${brand.subtitle}`.trim(),
    alreadyHaveAccount:
      brand.alreadyHaveAccount?.trim() ||
      fallback.alreadyHaveAccount ||
      "Already have an account?",
    footerCopyright:
      brand.footerCopyright?.trim() ||
      fallback.footerCopyright ||
      "© {year} Westara",
  };
}

export type LandingStrings = {
  hero: {
    /** Locale-parity label — homepage hero secondary is secondaryCta → /plans. */
    seeHowItWorks: string;
    /**
     * Primary gold CTA — Free cloud plan. Optional on older locale JSON
     * (falls back to brand.headerCta).
     */
    primaryCta?: string;
    /** Compact chrome CTA (header). Optional — falls back to primaryCta. */
    headerCta?: string;
    /**
     * Secondary outline CTA. Homepage uses plans (`/plans`).
     * Older locales may still say self-host — the page links `/plans` for EN/DE.
     */
    secondaryCta?: string;
    /**
     * Whisper under the two hero CTAs.
     * Optional for older locale JSON — callers fall back to finalCta.trialLine.
     */
    trialLine?: string;
    microLine: string;
    /** Compact Bridge caption; keep in sync with bridgePreview.heroMergedCaption. */
    mergeLine: string;
    /**
     * Four jobs under the hero lead. Optional on older locale JSON —
     * catalog falls back to EN.
     */
    proofPointsAria?: string;
    proofPoints?: readonly [string, string, string, string] | string[];
    /** Connect whisper under proof chips — optional on older locale JSON. */
    depotLine?: string;
    depotAria?: string;
  };
  /** Structural parity / captions — hero is text-first. */
  oneSystem: {
    title: string;
    subtitle: string;
    destinationMeta: string;
  };
  paths: {
    /** Optional chip — catalog falls back to EN. */
    eyebrow?: string;
    title: string;
    subtitle: string;
    /** Three activation steps (account → numbers → overview). */
    steps: [
      { title: string; body: string },
      { title: string; body: string },
      { title: string; body: string },
    ];
    /** Label above investments / household product proof. */
    proofLabel: string;
    portfolio: { title: string; description: string };
    household: { title: string; description: string };
    /** Trial whisper under the three steps — not a second slogan. */
    footnote: string;
    /** Optional text link to /plans. Catalog falls back to EN. */
    plansLink?: string;
    /**
     * Console map in the same #how-it-works act.
     * Optional on older locale JSON — catalog falls back to EN.
     */
    consoleMap?: {
      title: string;
      subtitle: string;
      helpLink: string;
      /** Phone + desktop PWA — not a seventh chapter. */
      useLine?: string;
      useHelpItem?: string;
      chapters: ReadonlyArray<{
        id:
          | "morning"
          | "accounts"
          | "household"
          | "investments"
          | "import"
          | "share";
        helpItem: string;
        title: string;
        body: string;
      }>;
    };
  };
  aiHelp: {
    title: string;
    subtitle: string;
    /** Section chip above the AI title (e.g. AI / KI). Optional for older locale JSON. */
    sectionEyebrow?: string;
    /** Decorative product surface (insight card) — optional for older locale JSON. */
    surface?: {
      eyebrow: string;
      question: string;
      lines: [string, string, string] | string[];
      promptLabel: string;
      promptHint: string;
    };
    pillars: Array<{
      id: "explain" | "sort" | "ask";
      title: string;
      description: string;
    }>;
    footnote: string;
  };
  privacyVault: {
    /** Section chip above the privacy title (e.g. Privacy / Privatsphäre). */
    eyebrow?: string;
    title: string;
    subtitle: string;
    pillars: Array<{
      id: "read-only" | "eu" | "your-data";
      title: string;
      description: string;
    }>;
    helpLink: string;
    footnote: string;
  };
  howItWorks: {
    title: string;
    subtitle: string;
    /** Short title + one calm body line — low cognitive load, scannable. */
    steps: [
      { title: string; body: string },
      { title: string; body: string },
      { title: string; body: string },
    ];
  };
  socialProof: {
    title: string;
    subtitle: string;
    quotes: Array<{ text: string; attribution: string }>;
    trustLine: string;
  };
  finalCta: {
    headline: string;
    trialLine: string;
    subtitle: string;
    button: string;
    /** Free-plan outline CTA. Optional on older locale JSON. */
    secondaryButton?: string;
    trustLine: string;
    plansLink: string;
  };
  /**
   * Four job wells — package/locale parity. Homepage no longer renders them.
   * Optional on older locale JSON — catalog falls back to EN.
   */
  jobs?: {
    eyebrow: string;
    title: string;
    subtitle: string;
    footnote: string;
    items: ReadonlyArray<{
      id: "budget" | "invest" | "recurring" | "categories";
      n: string;
      kicker: string;
      title: string;
      body: string;
    }>;
    wells: {
      budgetAria: string;
      investAria: string;
      recurringAria: string;
      categoriesAria: string;
      monthly: string;
      yearly: string;
      recurring: ReadonlyArray<{
        id: "apple" | "netflix" | "liability";
        name: string;
      }>;
      categories: ReadonlyArray<{
        id: "rewe" | "bahn" | "apple";
        merchant: string;
        category: string;
      }>;
    };
  };
  features?: {
    eyebrow: string;
    title: string;
    subtitle: string;
    items: ReadonlyArray<{ n: string; title: string; body: string }>;
  };
  consoles?: {
    eyebrow: string;
    title: string;
    subtitle: string;
  };
  deviceStage?: {
    badge: string;
    clock: string;
    today: string;
    phoneHint: string;
    rail: readonly string[];
    tabs: readonly string[];
    /** Optional on older locale JSON — catalog falls back to EN. */
    carouselAria?: string;
    slides?: {
      overview: { label: string; section?: string };
      household: { label: string; section?: string };
      holdings: { label: string; section?: string };
      rows: {
        cash: string;
        depot: string;
        property: string;
        btcShare: string;
      };
    };
    dashboard?: {
      greeting: string;
      netWorthLabel: string;
      netWorthLink: string;
      allocationLabel: string;
      slices: {
        etfs: string;
        stocks: string;
        bonds: string;
        crypto: string;
      };
      cashFlowLabel: string;
      thisMonth: string;
      inflow: string;
      outflow: string;
      recentActivity: string;
      viewAll: string;
      cashWeeks: readonly string[];
      activities: ReadonlyArray<{ title: string; meta: string; date: string }>;
    };
  };
  pricingTeaser?: {
    eyebrow: string;
    title: string;
    subtitle: string;
    familyLine: string;
    trust: string;
    /** Optional — catalog falls back to EN freeze. */
    plansLink?: string;
    free?: {
      kicker: string;
      label: string;
      price?: string;
      body: string;
      cta: string;
    };
    solo?: {
      kicker: string;
      label: string;
      priceMain?: string;
      pricePeriod?: string;
      body: string;
      cta: string;
    };
  };
};

export type GrokPrivacyStrings = {
  title: string;
  summary: string;
  dpaLine: string;
  bullets: [string, string, string];
  footnote: string;
};

export type MarketingLocaleBundle = {
  brand: NormalizedBrandStrings | BrandStrings;
  nav: ReturnType<typeof buildNavLabels>;
  landing: LandingStrings;
  accountSourceChips: readonly [string, string, string];
  plansPage: ReturnType<typeof buildPlansPage>;
  helpUi: ReturnType<typeof buildHelpUi>;
  grokPrivacy: GrokPrivacyStrings;
  bridgePreview: ReturnType<typeof buildBridgePreview>;
  householdPreview: ReturnType<typeof buildHouseholdPreview>;
  cookieConsent: CookieConsentStrings;
  imprintChrome: ImprintChromeStrings;
};
