/**
 * English landing copy — sparse flagship narrative (≤6 acts).
 * Marketing-web owns presentation; this package owns pure strings.
 */

export const MARKETING_ACCOUNT_SOURCE_CHIPS = [
  "Bank cash",
  "Portfolio depot",
  "BTC-ready",
] as const;

export const MARKETING_LANDING = {
  hero: {
    /** Locale-parity / compact captions — homepage hero secondary is secondaryCta → /plans. */
    seeHowItWorks: "See the morning view",
    /** Primary gold CTA — free trial (Solo trial detail lives on Plans). */
    primaryCta: "Start free",
    /** Compact header gold CTA — Solo trial URL. */
    headerCta: "Start free",
    /** Secondary outline CTA — plans page. Self-host lives on /plans. */
    secondaryCta: "See plans",
    /**
     * Under the two hero CTAs. Empty: H1 + lead already name the job.
     * Solo/Family trial detail lives on Plans / Final CTA.
     */
    trialLine: "",
    /**
     * Micro-trust only — optional two-factor.
     * Not a second slogan (H1 owns the job). Start9 product name stays on Plans.
     */
    microLine: "Optional two-factor sign-in",
    /**
     * Kept for locale parity + compact Bridge caption (not under hero card).
     * Benefit-only — no bank/depot/BTC laundry list.
     */
    mergeLine: "One clear overview before the day starts.",
    /**
     * Scannable jobs under the lead — what H1 does not already say.
     * Accounts / income live in the subtitle body. No cancel-for-you, no “AI”.
     * Depot names may appear as copy; broker marks belong on Tarife cards, not
     * the hero or sticky header (those read as partnership).
     */
    proofPointsAria: "What the overview covers",
    proofPoints: ["Banks", "Brokers", "Income & expenses", "Mobile & desktop"],
    depotLine: "Connect eToro or import a broker CSV",
    depotAria:
      "Connect eToro or import a broker CSV. Not affiliated with any broker.",
  },
  /**
   * Structural parity / compact captions — hero is text-first.
   * Steps act owns product proof (investments + household).
   */
  oneSystem: {
    title: "Your morning overview",
    subtitle: "Investments, cash, and budget — together before the day starts.",
    destinationMeta: "Everything in one place",
  },
  /**
   * Act 2 — three activation steps (id=how-it-works). Frozen homepage copy.
   * Answers “can I get that number without a project?” then stops.
   * Portfolio / household labels stay for product-proof captions elsewhere.
   */
  paths: {
    eyebrow: "Start",
    title: "Three steps. Then the number.",
    subtitle: "Not a setup project. Any order, once the books are in.",
    steps: [
      {
        title: "Open the account",
        body: "Create Westara and confirm the email.",
      },
      {
        title: "Bring the numbers in",
        body: "Add or connect cash, depot, cards, eToro. Bookings arrive. Categories land.",
      },
      {
        title: "Read the morning",
        body: "The overview is ready. Household and depot you run afterwards — categories, recurring, budget, reports.",
      },
    ],
    proofLabel: "Investments and household — whenever you’re ready",
    portfolio: {
      title: "Portfolio console",
      description: "See the mix. Ask why it moved.",
    },
    household: {
      title: "Household console",
      description:
        "Year plan and actuals — clear on their own, with or without a depot.",
    },
    footnote: "Try Solo free. No card to start.",
    /** Quiet text link under the steps — not a second gold CTA. */
    plansLink: "See plans",
    /**
     * Console map in the same #how-it-works act (not a second how-it-works).
     * Chooser stays on /plans. Help owns the encyclopedia.
     */
    consoleMap: {
      title: "What's in the morning picture",
      subtitle:
        "Household, depot, accounts, and sharing — one picture in the morning.",
      helpLink: "More in Help",
      useLine: "Phone, tablet, and desktop — the same app, ready to install.",
      useHelpItem: "start-install",
      chapters: [
        {
          id: "morning" as const,
          helpItem: "command-bridge",
          title: "Morning summary",
          body: "Cash, investments, and household in one picture. Set the focus on household, investments, or both.",
        },
        {
          id: "accounts" as const,
          helpItem: "accounts-registry",
          title: "Accounts",
          body: "Giro, savings, Bausparen, cards, and loans — each account in its place. File import or live bank on paid tarifs.",
        },
        {
          id: "household" as const,
          helpItem: "household-budget",
          title: "Household",
          body: "Year plan next to actuals. Categories and rules sort the bookings. Contracts and subscriptions with term and next date.",
        },
        {
          id: "investments" as const,
          helpItem: "command-fleet",
          title: "Investments",
          body: "Stocks, ETFs, and Bitcoin you hold. Illiquid assets — home, vehicle, valuables — in the same picture.",
        },
        {
          id: "import" as const,
          helpItem: "ais-file-or-live",
          title: "Import and live bank",
          body: "CSV, CAMT, broker CSV, and eToro on every tarif, including Free. Live bank on Solo and Family.",
        },
        {
          id: "share" as const,
          helpItem: "household-share",
          title: "Share",
          body: "Up to six people, each with their own login, and a shared morning summary. Me, a person, or All is a filter. You can protect every login with two-factor.",
        },
      ],
    },
  },
  /**
   * Act 3 — AI leverage (between steps and privacy).
   * Capability first; privacy act still owns control boundaries.
   */
  aiHelp: {
    /** Section chip above the AI title — short, locale-specific. */
    sectionEyebrow: "AI",
    title: "Ask. Don’t guess.",
    subtitle:
      "It explains numbers already on screen — when you ask. Always optional. Never advice.",
    /** Small product-shaped surface — not a full chat dump. */
    surface: {
      eyebrow: "Insight",
      question: "Why did this month’s spending rise?",
      lines: [
        "Groceries and transport ran above plan.",
        "Income matched the plan — the month is still positive.",
        "Ask a follow-up on the budget screen when you’re ready.",
      ],
      promptLabel: "Ask Westara…",
      promptHint: "e.g. What can I trim without hurting the plan?",
    },
    pillars: [
      {
        id: "explain",
        title: "Why something moved",
        description:
          "Morning view, budget, and holdings — in words, when you ask.",
      },
      {
        id: "sort",
        title: "Less sorting by hand",
        description:
          "Imports and categories with help, so the morning stays the morning.",
      },
    ],
    footnote:
      "Not financial advice · You choose when AI is on · Solo & Family for full help",
  },
  /** Act 4 — privacy brand pillar. Frozen homepage copy. */
  privacyVault: {
    eyebrow: "Privacy",
    title: "Behind your sign-in.",
    subtitle: "Read only. Not a bank. What you connect stays yours.",
    pillars: [
      {
        id: "read-only",
        title: "Read only",
        // Interim line (Legal L-46). At the finAPI launch gate the canon PIN/TAN
        // line (bank login and TANs go into finAPI's form, not Westara) replaces it.
        description:
          "finAPI (BaFin AISP) talks to the bank. Westara never sees your PINs or TANs. It cannot move money.",
      },
      {
        id: "eu",
        title: "Behind your sign-in",
        description:
          "Behind your sign-in. Other households never see your numbers.",
      },
      {
        id: "your-data",
        title: "Your data",
        description:
          "Export the whole database, re-import it, delete the account — whenever you want.",
      },
    ],
    helpLink: "How we protect your data",
    footnote:
      "Not financial advice. AI only if you turn it on. Self-host from source: technical setup today. A ready-to-run Docker image and the Start9 package are in progress.",
  },
  /**
   * Legacy structural parity — homepage folds steps into paths (id=how-it-works).
   * Kept in sync with paths.steps for locale tests and interim imports.
   */
  howItWorks: {
    title: "Three steps. Then the number.",
    subtitle: "Not a setup project. Any order, once the books are in.",
    steps: [
      {
        title: "Open the account",
        body: "Create Westara and confirm the email.",
      },
      {
        title: "Bring the numbers in",
        body: "Add or connect cash, depot, cards, eToro. Bookings arrive. Categories land.",
      },
      {
        title: "Read the morning",
        body: "The overview is ready. Household and depot you run afterwards — categories, recurring, budget, reports.",
      },
    ],
  },
  /**
   * Act 6 — illustrative scenarios (not testimonials).
   * Three short job-based cards; labels are scenario names, not people.
   */
  socialProof: {
    title: "Feel the difference",
    subtitle: "Illustrative scenarios — not customer quotes.",
    quotes: [
      {
        text: "Depot, checking, and Bitcoin in one morning view — without a spreadsheet. Finally a number I trust.",
        attribution: "Investments",
      },
      {
        text: "Household budget only. Year plan and actuals — in words we already use. The month stays leadable.",
        attribution: "Household",
      },
      {
        text: "EUR salary, USD depot, some Bitcoin. One home currency for the morning — then the day can start.",
        attribution: "Multi-currency",
      },
    ],
    trustLine: "Yours with your login · not financial advice",
  },
  /** Act 7 — trial + free */
  finalCta: {
    headline: "Try the full overview free.",
    /** Empty: subtitle owns the trial line. */
    trialLine: "",
    subtitle: "Solo trial, no card. Bank import and AI included for the trial.",
    button: "Try free",
    secondaryButton: "See plans",
    trustLine: "Behind your sign-in",
    plansLink: "Compare all plans",
  },
  /**
   * Package copy / locale parity — four job wells.
   * Homepage no longer renders this grid (hero + steps own the morning).
   */
  jobs: {
    eyebrow: "The console",
    title: "Household and investments, in one sitting",
    subtitle: "Know where your money is, and where it is going.",
    footnote:
      "Illustrative figures — not a model portfolio, not a recommendation. In the app: your books.",
    items: [
      {
        id: "budget" as const,
        n: "01",
        kicker: "Budget",
        title: "A year plan you can hold",
        body: "Plan and actuals in words you already use. The month does not surprise you.",
      },
      {
        id: "invest" as const,
        n: "02",
        kicker: "Invest",
        title: "See the mix. Know what moved.",
        body: "Overnight picture in one home currency — not a show.",
      },
      {
        id: "recurring" as const,
        n: "03",
        kicker: "Recurring",
        title: "See what repeats",
        body: "Subscriptions as spend you can plan for. Westara does not cancel for you.",
      },
      {
        id: "categories" as const,
        n: "04",
        kicker: "Categories",
        title: "Assigned, not sorted by hand",
        body: "Imports land in a category so you spend the morning on the month, not on the sheet.",
      },
    ],
    wells: {
      budgetAria: "Example household plan versus actuals",
      investAria: "Example largest holdings by weight",
      recurringAria: "Example recurring subscriptions",
      categoriesAria: "Example spending assigned to categories",
      monthly: "Monthly",
      yearly: "Yearly",
      recurring: [
        { id: "apple" as const, name: "Apple" },
        { id: "netflix" as const, name: "Netflix" },
        { id: "liability" as const, name: "Personal liability" },
      ],
      categories: [
        { id: "rewe" as const, merchant: "REWE", category: "Groceries" },
        {
          id: "bahn" as const,
          merchant: "Deutsche Bahn",
          category: "Transport",
        },
        { id: "apple" as const, merchant: "Apple", category: "Subscriptions" },
      ],
    },
  },
  features: {
    eyebrow: "Control",
    title: "Not wealth on display. Wealth under control.",
    subtitle:
      "This page does not sell a lifestyle. It sells the moment you know where you stand.",
    items: [
      {
        n: "01",
        title: "One view instead of five apps",
        body: "Bank, broker, sheet, wallet — together, so you can decide in the morning.",
      },
      {
        n: "02",
        title: "Know what moved",
        body: "Investments as a situation picture, not a show. Overnight, in one place.",
      },
      {
        n: "03",
        title: "Run the household",
        body: "Plan and actuals in words you already use. The month does not surprise you.",
      },
      {
        n: "04",
        title: "Bitcoin in the same picture",
        body: "No second truth in a side app. One number, one home currency.",
      },
      {
        n: "05",
        title: "Ask, don’t guess",
        body: "AI explains your numbers — when you want. You decide. Not advice.",
      },
      {
        n: "06",
        title: "Stays yours",
        body: "Export, import, self-host.",
      },
    ],
  },
  consoles: {
    eyebrow: "Two consoles. One overview.",
    title: "Run investments and household — apart or together",
    subtitle:
      "Start where life is loud. The overview joins them when you are ready.",
  },
  deviceStage: {
    badge: "Illustrative · live DNA",
    clock: "09:41",
    today: "today",
    phoneHint: "Largest positions",
    rail: ["Overview", "Accounts", "Investments", "Spending"],
    tabs: ["Overview", "Accounts", "Investments", "Spending"],
    carouselAria: "Morning view preview",
    slides: {
      overview: { label: "Overview", section: "Wealth by type" },
      household: { label: "Household", section: "This month" },
      holdings: { label: "Holdings", section: "Largest positions" },
      rows: {
        cash: "Accounts",
        depot: "Depot",
        property: "Property",
        btcShare: "of which Bitcoin",
      },
    },
    dashboard: {
      greeting: "Overview",
      netWorthLabel: "Net worth",
      netWorthLink: "View net worth",
      allocationLabel: "Allocation",
      slices: {
        etfs: "Equities",
        stocks: "Bitcoin",
        bonds: "Cash",
        crypto: "Other",
      },
      cashFlowLabel: "Household cash flow",
      thisMonth: "This month",
      inflow: "In",
      outflow: "Out",
      recentActivity: "Recent activity",
      viewAll: "View all",
      cashWeeks: ["Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep"],
      activities: [
        { title: "Salary", meta: "Income", date: "Sep 1" },
        { title: "REWE", meta: "Groceries", date: "Sep 9" },
        { title: "Apple", meta: "Subscriptions", date: "Sep 8" },
      ],
    },
  },
  pricingTeaser: {
    eyebrow: "Pricing",
    title: "Start free. Pay when the overview holds.",
    subtitle:
      "Try Solo free, no card. Then you stay on Free with limits — or keep Solo.",
    free: {
      kicker: "Try the overview",
      label: "Free",
      price: "€0",
      body: "Morning overview, household, depot — one person. No bank import, no AI.",
      cta: "Start free",
    },
    solo: {
      kicker: "Full overview",
      label: "Solo",
      priceMain: "€12.99/mo",
      pricePeriod: "€99/yr",
      body: "Bank import, categories, AI help, reports — one person.",
      cta: "Try free",
    },
    familyLine:
      "Family: up to 6 people, own logins, shared morning summary. See plans.",
    trust: "No card to start. Cancel in the app.",
    plansLink: "Compare all plans",
  },
} as const;

export const MARKETING_BRIDGE_PREVIEW_COPY = {
  eyebrow: "Your morning summary",
  title: "Wealth & investments",
  /**
   * Product-screen line — overnight clarity (pills own sources; lead owns trust).
   */
  subtitle: "Sample numbers — what moved overnight, in one place.",
  /** Compact density only; keep in sync with landing.hero.mergeLine. */
  heroMergedCaption: "One clear overview before the day starts.",
  ariaLabel:
    "Example wealth summary with sample stocks, bank cash, Bitcoin, and multi-currency totals",
  heatmapAria: "Sample holdings momentum",
  sourcesAria: "Account sources",
  allocationAria: "Example portfolio allocation by listing market",
  homeCurrencyBadge: "Home EUR",
  totalLabel: "Total",
  /**
   * Paths “Investments” stage — largest positions by weight (Holdings mode).
   * Hero Bridge owns Categories donut; do not twin market-mix here.
   */
  holdingsEyebrow: "Holdings",
  holdingsTitle: "Largest positions",
  holdingsSubtitle: "By weight — top names in the portfolio",
  holdingsAria: "Example largest holdings by portfolio weight",
  /** Label for the residual “Other” bar in holdings-by-weight. */
  holdingsOther: "Other",
  allocation: {
    equity: "Equities",
    us_equity: "US-listed",
    eu_equity: "Europe-listed",
    bitcoin: "Bitcoin",
    cash: "Bank & cash",
  },
} as const;

export const MARKETING_HOUSEHOLD_PREVIEW_COPY = {
  eyebrow: "Household spending",
  title: "This month’s spending",
  subtitle: "Income, bills, and everyday costs — how this month is going.",
  caption: "Example view — yours updates as you log spending.",
  ariaLabel:
    "Example household budget with sample income, spending, and categories",
  /** Progressbar accessible name: category label. */
  planUsedAria: (label: string) => `Plan used: ${label}`,
  categoriesTitle: "By category",
  kpis: {
    income: "Income",
    spent: "Spent",
    net: "Left this month",
    planUsed: "Plan used",
    /** Prefix before planned amounts under KPIs (e.g. “Plan €6,200”). */
    planned: "Plan",
  },
  mood: {
    title: "On track",
    message: "Spending is lining up with your plan.",
  },
  categories: {
    rent: "Rent",
    groceries: "Groceries",
    transport: "Transport",
    childcare: "Childcare & school",
  },
} as const;

/** @deprecated Prefer MARKETING_LANDING — kept for interim imports. */
export const MARKETING_LANDING_PROOF_PILLS = [
  "Net worth in your home currency",
  "History, cost basis and budgets keep original amounts",
  "Bitcoin in treasury",
] as const;

export const MARKETING_LANDING_FEATURES = [
  {
    id: "benefit-0",
    title: "Cash, depots, and Bitcoin — one morning summary",
    body: "Cash, depots, and Bitcoin — one morning summary",
  },
  {
    id: "benefit-1",
    title:
      "Net worth in your home currency — live balances convert; history, cost basis and budgets keep their original amounts",
    body: "Net worth in your home currency — live balances convert; history, cost basis and budgets keep their original amounts",
  },
  {
    id: "benefit-2",
    title:
      "Import or log — Westara brings accounts together in your private overview",
    body: "Import or log — Westara brings accounts together in your private overview",
  },
] as const;

export const MARKETING_LANDING_FEATURES_SECTION = {
  title: MARKETING_LANDING.oneSystem.title,
  subtitle: MARKETING_LANDING.oneSystem.subtitle,
};

export const MARKETING_LANDING_PATHS = MARKETING_LANDING.paths;

export const MARKETING_LANDING_HOW_IT_WORKS = {
  title: MARKETING_LANDING.howItWorks.title,
  subtitle: MARKETING_LANDING.howItWorks.subtitle,
  steps: MARKETING_LANDING.howItWorks.steps.map((step, i) => ({
    id: `step-${i}`,
    title: step.title,
    body: step.body,
  })),
};

export const MARKETING_LANDING_PRIVACY = MARKETING_LANDING.privacyVault;

export const MARKETING_LANDING_PRICING_TEASER = {
  title: MARKETING_LANDING.pricingTeaser.title,
  subtitle: MARKETING_LANDING.pricingTeaser.subtitle,
  cta: MARKETING_LANDING.pricingTeaser.plansLink,
};

export const MARKETING_LANDING_FINAL_CTA = {
  title: MARKETING_LANDING.finalCta.headline,
  subtitle: MARKETING_LANDING.finalCta.subtitle,
  secondary: "Already aboard? Sign in",
};

export const MARKETING_LANDING_PREVIEW = {
  eyebrow: MARKETING_BRIDGE_PREVIEW_COPY.eyebrow,
  title: MARKETING_BRIDGE_PREVIEW_COPY.title,
  subtitle: MARKETING_BRIDGE_PREVIEW_COPY.subtitle,
  caption: MARKETING_BRIDGE_PREVIEW_COPY.heroMergedCaption,
  kpis: [
    { label: "Net worth", value: "€231k" },
    { label: "Equities", value: "€132k" },
    { label: "Cash", value: "€34k" },
  ],
};
