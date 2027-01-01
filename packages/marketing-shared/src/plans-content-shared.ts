/** Full public plans page EN copy (mirrors product auth-marketing pricing + FAQ). */

/** EUR list prices for paid /plans cards. In-app Plans reads the same numbers. */
export const MARKETING_PAID_PLAN_AMOUNTS = {
  saas_pro: {
    monthlyMinor: 1299,
    yearlyMinor: 9900,
    currency: "EUR",
  },
  saas_family: {
    monthlyMinor: 1799,
    yearlyMinor: 13900,
    currency: "EUR",
  },
} as const;

export type MarketingPaidPlanId = keyof typeof MARKETING_PAID_PLAN_AMOUNTS;

export type MarketingPlanAmounts = {
  monthlyMinor: number;
  yearlyMinor: number;
  currency: "EUR";
};

export function marketingPaidPlanAmounts(
  planId: string,
): MarketingPlanAmounts | null {
  if (planId === "saas_pro" || planId === "saas_family") {
    return MARKETING_PAID_PLAN_AMOUNTS[planId];
  }
  return null;
}

/** `floor((monthly*12 - yearly) / (monthly*12) * 100)`. Same unit on both args. */
export function floorYearlySavingsPercent(
  monthly: number,
  yearly: number,
): number {
  const full = monthly * 12;
  if (!(full > 0) || !Number.isFinite(full) || !Number.isFinite(yearly)) {
    return 0;
  }
  return Math.floor(((full - yearly) / full) * 100);
}

function formatMarketingEnEurMinor(minor: number): string {
  if (minor % 100 === 0) return `€${minor / 100}`;
  return `€${(minor / 100).toFixed(2)}`;
}

function marketingEnPriceFallback(amounts: MarketingPlanAmounts): string {
  return `${formatMarketingEnEurMinor(amounts.monthlyMinor)}/mo · ${formatMarketingEnEurMinor(amounts.yearlyMinor)}/yr`;
}

function marketingEnYearlySavingsLabel(amounts: MarketingPlanAmounts): string {
  const percent = floorYearlySavingsPercent(
    amounts.monthlyMinor,
    amounts.yearlyMinor,
  );
  return `Save ${percent}% yearly`;
}

const SOLO_PLAN_AMOUNTS = MARKETING_PAID_PLAN_AMOUNTS.saas_pro;
const FAMILY_PLAN_AMOUNTS = MARKETING_PAID_PLAN_AMOUNTS.saas_family;

export const MARKETING_PLANS_PAGE = {
  eyebrow: "Pricing",
  title: "Plans at a glance",
  /**
   * One lead under H1: free + trial friction only.
   * Upgrade path lives on the cards (Solo / Family) — do not restate here.
   * Trust is a separate short whisper (not the full hero laundry list).
   */
  subtitle: "Try Solo free, then Free with limits.",
  /** Canon v1.4.1 trial line (Solo only); empty = not rendered. */
  trialLine:
    "Solo trial: 34 days, no card, one per new household. AI included.",
  /** Short privacy/geo whisper on plans intro (link target: /privacy). */
  trustLine: "Behind your sign-in",
  teaserLine: "Solo: bank import and AI · Family: share access",
  comparisonTitle: "Compare plans",
  comparisonIncluded: "Yes",
  comparisonNotIncluded: "No",
  /** Paid cells on rows that are not live yet. */
  comparisonComing: "Coming",
  /** Paid cells on the bank-connection row. Visible text, not a check. */
  comparisonLimited: "Limited availability",
  comparisonUnlimited: "Unlimited",
  comparisonSolo: "One person",
  comparisonMembers: (count: number) => `Up to ${count} people`,
  comparisonAiMessages: (count: number) => `${count} / month`,
  /**
   * Pricing legal note. Use `{terms}` where the terms link label should appear
   * (rendered as a link to /terms on the plans page).
   */
  footnote:
    "Final prices. No VAT is charged under Section 19 UStG (German small business scheme). Home-server builds include the full app; donations are optional. Manage paid upgrades in your account. See {terms} for trial, plan changes, cancellation, and withdrawal.",
  /** Tagline only — body carries Start9 detail (avoid cloning the paragraph). */
  sovereignLine: "Same full app at home — no subscription.",
  sovereignBlockTitle: "Your own server",
  sovereignBlockBody:
    "Self-host from source (technical setup). The ready-to-run Docker image is available. The same full app, without a subscription gate. Not air-gap: default marks still call Yahoo and CoinGecko when the box has clearnet; a bank connection (AIS) is not yet generally available and would share raw lines with the AISP. Optional donations support the project. Help has the honest install path.",
  sovereignLink: "How to self-host",
  /** Kept for structured data / tests; not rendered on /plans (Help owns Q&A). */
  faqTitle: "Common questions",
  /** Quiet link under lower stack → Help pricing article. */
  helpLink: "More answers in Help",
  /** Quiet link under lower stack → homepage console map. */
  productMapLink: "What's in the morning picture",
  /** On every tarif card — broker rails, not Open Banking. */
  brokerLine: "eToro and broker CSV import",
  ctaFree: "Start free Solo trial",
  ctaUpgrade: "Try Solo free, keep Solo later in your account",
  plans: [
    {
      slug: "free" as const,
      planId: "saas_free" as const,
      label: "Free",
      jobTitle: "After the test",
      priceFallback: "€0",
      description:
        "What you keep after your Solo trial — portfolio, household budget, and export. Limited, no charge.",
      badge: null as string | null,
      cta: "Start free Solo trial",
      includes: [
        "Morning summary — cash, investments, household",
        "Household budget & actuals",
        "File import ·\u00a0export",
      ],
      notIncluded: "No live bank sync or AI",
      comingSoon: undefined as string | undefined,
      recommended: false,
    },
    {
      slug: "pro" as const,
      planId: "saas_pro" as const,
      label: "Solo",
      jobTitle: "One person",
      amounts: SOLO_PLAN_AMOUNTS,
      priceFallback: marketingEnPriceFallback(SOLO_PLAN_AMOUNTS),
      /** vs 12× monthly list (floor % off yearly). */
      yearlySavingsLabel: marketingEnYearlySavingsLabel(SOLO_PLAN_AMOUNTS),
      description: "AI categories and Ask — one person only, no invites.",
      badge: "Bank import & AI",
      cta: "Start free Solo trial",
      includes: [
        "Everything in Free",
        "AI categories & AI chat (Ask)",
        "Year-end reports",
      ],
      notIncluded: undefined as string | undefined,
      /** Shown muted with a "Coming" chip — not a ✓ until live bank ships in prod. */
      comingSoon: "Live bank sync (Open Banking)" as string | undefined,
      recommended: true,
    },
    {
      slug: "family" as const,
      planId: "saas_family" as const,
      label: "Family",
      jobTitle: "Share access with others",
      amounts: FAMILY_PLAN_AMOUNTS,
      priceFallback: marketingEnPriceFallback(FAMILY_PLAN_AMOUNTS),
      /** vs 12× monthly list (floor % off yearly). */
      yearlySavingsLabel: marketingEnYearlySavingsLabel(FAMILY_PLAN_AMOUNTS),
      description:
        "Up to six people with their own logins and a shared morning summary. Me / person / All is a filter, not one shared book.",
      badge: "Shared access",
      cta: "Choose Family",
      includes: [
        "Everything in Solo",
        "Invite people (up to 6)",
        "Shared morning summary",
        "Me / person / All filter — not one shared book",
      ],
      notIncluded: undefined as string | undefined,
      comingSoon: undefined as string | undefined,
      recommended: false,
    },
  ],
  comparisonRows: [
    {
      id: "bank_open_banking" as const,
      label: "Bank connection (read-only)",
    },
    {
      id: "budget_intelligence" as const,
      label: "Bank import with AI",
    },
    {
      id: "max_ai_messages_month" as const,
      label: "AI credits / month",
    },
    { id: "max_symbols" as const, label: "Investments" },
    { id: "max_household_members" as const, label: "People" },
    {
      id: "household_invites" as const,
      label: "Shared morning summary",
    },
    {
      id: "two_factor" as const,
      label: "Two-factor login (authenticator app)",
    },
  ],
  faq: [
    {
      id: "optionalModules",
      question: "Do I need both portfolio and household budget?",
      answer:
        "No — use one, both, or start with what you need. Your morning summary shows what you've set up and grows with you.",
    },
    {
      id: "missingOnFree",
      question: "What's missing on the free plan?",
      answer:
        "No live bank sync, no AI categories, and no AI chat. Morning summary, file import (CSV/CAMT), household budget, and export still work.",
    },
    {
      id: "multiCurrency",
      question: "Can I mix EUR, USD, and other currencies?",
      answer:
        "Yes. Pick a home currency: EUR by default, or USD, CAD, GBP, CHF or BTC. Live balances in these currencies convert into it for one net-worth number; history, cost basis and budgets keep their original amounts. Pure EUR portfolios work exactly as before.",
    },
    {
      id: "bitcoin",
      question: "Does Westara support Bitcoin?",
      answer:
        "Yes — Bitcoin is a first-class part of your treasury, not a side crypto tab. Track wallet or exchange balances, see live marks and weight next to cash and equities, and keep keys in your own wallet. Westara never holds your Bitcoin.",
    },
    {
      id: "privacy",
      question: "Who can see my financial data?",
      answer:
        "Only you, with your sign-in. We don't sell your data. We don't use your financial data for advertising, ours or anyone else's. Product news by email only if you opt in. Bank connection (read-only) – not yet generally available on the Solo and Family plans. It will not be Westara-blind: the BaFin-supervised account-information provider (finAPI) will see raw bank lines. Other households never see your numbers. People you invite on a Family plan only see what you share with them. When you use Ask Westara, and automatically for some AI features (e.g. sorting new bank transactions or the daily watchlist summary), we send the data needed for that task to an AI provider in the US. Details are in our privacy policy.",
    },
    {
      id: "proOrFamily",
      question: "Solo or Family — which fits me?",
      answer:
        "Solo is for one person: bank import with AI, AI chat help, and year-end reports — you use it alone. Family adds up to 6 people with their own logins and a shared morning summary — partner, roommate, adult child, or anyone you trust. Me / person / All is a filter, not one shared book.",
    },
    {
      id: "whenPaid",
      question: "When do I need a paid plan?",
      answer:
        "You start free. Upgrade when you want bank import with AI, AI chat help, or shared access with others. Solo includes a free trial — no credit card required.",
    },
    {
      id: "trial",
      question: "Is there a free trial on paid plans?",
      answer:
        "Yes, on Solo only. 34 days of Solo, no card, one per new household. Family has no free trial; you can upgrade to Family in your account whenever you're ready. Cancel anytime from your account.",
    },
    {
      id: "cancel",
      question: "Can I cancel anytime?",
      answer:
        "Yes — cancel anytime from your account. You can always download your information.",
    },
    {
      id: "sovereign",
      question: "Can I self-host Westara?",
      answer:
        "Yes, self-host from source (technical setup). The ready-to-run Docker image is available. The same full app, no subscription or feature limits; optional donations support the project. Optional outbound (prices, AIS, AI) is your choice; a bank connection (AIS) is not yet generally available and would share raw lines with the AISP, also on a home server. Cloud SaaS stays the simplest path for most people.",
    },
  ],
} as const;

export const MARKETING_GROK_PRIVACY = {
  title: "What Ask Westara sends",
  summary: "Ask Westara is AI chat included on Solo and Family (not on Free).",
  dpaLine:
    // Legal-approved AI data line (Legal correction 1 Oct, supersedes canon v1.6 text) — quote exactly.
    "When you use Ask Westara, and automatically for some AI features (e.g. sorting new bank transactions or the daily watchlist summary), we send the data needed for that task to an AI provider in the US. Details are in our privacy policy.",
  bullets: [
    "Ask Westara uses figures already on screen — holdings, spending, cash by account name. Westara never puts keys or a vault export into the content of an AI request. Anything you type or paste yourself goes to the AI provider as written. IBANs we detect are removed first; this doesn't work in every case",
    "Same Me / person / All filter as your money pages. Nothing is written to your books without Confirm",
    "Built-in tips still work when chat is off or you've reached your limit",
  ],
  footnote:
    "Not financial advice. If you type private details into chat, later messages may include them — you can clear the chat anytime.",
} as const;

export const MARKETING_HELP_UI = {
  searchPlaceholder: "Budget, plans, privacy…",
  searchAriaLabel: "Search help articles",
  clearSearchAria: "Clear search",
  clearSearchLabel: "Clear",
  resultsCount: (count: number) =>
    count === 1 ? "1 result" : `${count} results`,
  topicsSummary: (answers: number, topics: number) =>
    `${answers} answers · ${topics} topics`,
  noMatchesTitle: "No matches",
  noMatchesHint: "Try another word, or pick a topic below.",
  resourcesHeading: "More help & contact",
  /** Short trust whisper (not the full hero laundry list). */
  trustLine: "Behind your sign-in",
  allTopicsLabel: "All",
  topicsNavAria: "Help topics",
  suggestedQueries: ["budget", "import", "privacy", "plans", "AI"] as const,
  copyAsMarkdown: "Copy as Markdown",
  copyCopied: "Copied — paste into your AI chat",
  copyFailed: "Could not copy",
  copyTopic: "Copy this topic",
  copyLibrary: "Copy all guides",
  copyPreamble:
    "You are answering how Westara works. Use only this manual. Do not invent features.",
  relatedHeading: "Related",
  copyCollection: "Collection",
  header: {
    eyebrow: "Help",
    title: "Answers for your money",
    description:
      "Plain-language guides for budget, investments, and privacy. No sign-in required.",
    getStartedFree: "Start free",
    signIn: "Sign in",
  },
} as const;

/** @deprecated Prefer MARKETING_NAV_LABELS from brand-shared (includes theme + menu). */
export const MARKETING_NAV_LABELS_EN = {
  product: "Product",
  plans: "Plans",
  help: "Help",
  navAria: "Marketing site",
  footerAria: "Footer",
  privacy: "Privacy",
  imprint: "Imprint",
  terms: "Terms",
  cookieSettings: "Cookie settings",
  language: "Language",
  languageSwitchTo: (code: string) => `Switch language to ${code}`,
  languageMenuAria: (current: string) => `Language, ${current}`,
  languageListAria: "Choose language",
  languageChangeFailed: "Couldn’t change language. Try again.",
  appLanguagesNote:
    "The Westara app is available in English, German, Spanish, French, Italian, Portuguese, Dutch, Danish, Polish, Greek, and Russian.",
  theme: "Display mode",
  themeDark: "Night",
  themeLight: "Day",
  themeSystem: "Auto",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  menuAria: "Site menu",
  skipToContent: "Skip to content",
  sourcesAria: "Account sources",
  heatmapAria: "Sample holdings momentum",
} as const;
