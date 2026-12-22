/**
 * Locale-neutral marketing brand defaults (EN).
 *
 * Name by surface (docs/marketing/concept.md §2 · docs/brand/public-kit.md):
 * - Header wordmark = MARKETING_BRAND_NAME ("Westara") — never "Westara SaaS"
 *   or "Westara Software" beside the mark.
 * - SEO / OG / schema = seoTitle or softwareName (entity + Germany).
 * - Footer whisper = footerTagline ("Software · Cloud SaaS · Germany").
 * - Hero H1 = benefit line only — no brand, no “Software”.
 *
 * Entity rule: never ship bare "Westara" as document title or OG title.
 * Signal SaaS/software + Germany/EU (meta, JSON-LD, subtitle, footer)
 * so we separate from fashion/jewelry SERPs and other Westara companies.
 */

export const MARKETING_BRAND_NAME = "Westara";

/** Product entity name for schema, applicationName, title templates. */
export const MARKETING_SOFTWARE_NAME = "Westara Software";

/**
 * Preferred public domains (strongest → fallback).
 * Production today: www.westara.io — .de is preferred when registered/DNS ready.
 */
export const MARKETING_PREFERRED_DOMAINS = [
  "westara.de",
  "westara.io",
  "westara.ai",
  "westara.app",
] as const;

export const MARKETING_BRAND = {
  name: MARKETING_BRAND_NAME,
  /** Short product entity — use in title templates / applicationName, not alone as page title. */
  softwareName: MARKETING_SOFTWARE_NAME,
  /**
   * Full document / meta title (SEO primary).
   * Home freeze: one overview instead of many books — not a generic SaaS stack.
   */
  seoTitle: "Westara – Every bank and broker in one private overview",
  /**
   * Full brand line for meta / OG (name + software promise + locale).
   * Footer brand lockup uses footerTagline (no “Westara” — name is beside the mark).
   */
  tagline: "Westara – Every bank and broker in one private overview",
  /**
   * Meta description — same meaning as the home freeze (not a generic stack).
   */
  metaDescription:
    "Instead of spreading accounts across banks and brokers into a spreadsheet: one overview with daily actuals, automatic.",
  /**
   * Quiet hero eyebrow — positioning line (not geo / Start9 / Docker).
   * SaaS + Germany live in footerTagline. Self-host is the hero micro line.
   */
  badge: "Private financial overview",
  /**
   * Homepage H1 — one outcome line. Wordmark stays in the header.
   * Mechanism (accounts / income / expenses) lives in subtitle body.
   */
  headline: "Bring clarity to your finances.",
  /**
   * Hero lead + body (`\n`). Pain questions, then what the overview joins.
   */
  subtitle:
    "Accounts at different banks? Spreadsheet chaos for the household view?\nEvery account, income and expenses. Daily actuals, automatic.",
  trustStrip: "Behind your sign-in",
  /**
   * Soft SaaS/geo line under the footer brand lockup (also meta/tests).
   * Self-host lives on micro / Plans — not here.
   */
  footerTagline: "Software · Cloud\u00a0SaaS · Germany",
  /**
   * Footer © endcap — `{year}` filled at render.
   * Operator + city sit on a separate meta line (not in this string).
   */
  footerCopyright: "© {year} Westara",
  /** Benefit-first bottom CTA line on plans (not a feature inventory). */
  freePlanLine:
    "Start free — one clear morning overview of portfolio, Bitcoin, and household budget.",
  headerCta: "Start free",
  signInCta: "Sign in",
  /**
   * Pre-footer secondary path: quiet question + text Sign in (not a second CTA pill).
   * Formal product voice — not casual Du.
   */
  alreadyHaveAccount: "Already have an account?",
  seePlansCta: "See plans",
  bullets: [
    "Cash, depots, and Bitcoin — one morning summary in Westara Software",
    "Net worth in your home currency — live balances convert; history, cost basis and budgets keep their original amounts",
    "Import or log — German SaaS that brings accounts together in your private overview",
  ],
} as const;

export const MARKETING_NAV_LABELS = {
  product: "Product",
  /** Kept for locale parity / footer; landing header no longer uses this. */
  howItWorks: "How it works",
  /** Kept for locale parity / footer; landing header uses `privacy`. */
  security: "Security",
  /** Header primary nav — plans page. Distinct from footer “Plans”. */
  pricing: "Pricing",
  plans: "Plans",
  help: "Help",
  navAria: "Westara Software marketing site",
  footerAria: "Footer",
  /** Footer column heading — product sitemap. */
  footerProductColumn: "Product",
  /** Footer column heading — legal / privacy. */
  footerLegalColumn: "Legal",
  /**
   * First product-column link (home). Not “Product” — that is the column label.
   */
  footerHome: "Overview",
  /** Footer Legal-column link → public press kit (`/press`). */
  footerBrand: "Press kit",
  /** Footer contact label before mailto. */
  footerContact: "Contact",
  /** Footer legal-column link → Help privacy & security. */
  footerSecurity: "Security",
  privacy: "Privacy",
  imprint: "Imprint",
  terms: "Terms",
  /** Footer legal link to the public cancellation page on the product app. */
  footerCancelContracts: "Cancel contracts here",
  cookieSettings: "Cookie settings",
  language: "Language",
  /** aria: switch locale — include target code in UI. */
  languageSwitchTo: (code: string) => `Switch language to ${code}`,
  /** Header/menu locale control — current language name filled in. */
  languageMenuAria: (current: string) => `Language, ${current}`,
  languageListAria: "Choose language",
  languageChangeFailed: "Couldn’t change language. Try again.",
  appLanguagesNote:
    "Westara Software is available in English, German, Spanish, French, Italian, Portuguese, Dutch, Danish, Polish, Greek, and Russian in the app.",
  theme: "Display mode",
  themeDark: "Night",
  themeLight: "Day",
  themeSystem: "Auto",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  menuAria: "Site menu",
  skipToContent: "Skip to content",
  /** Footer utility — scroll to page top (same-page #top). */
  backToTop: "Back to top",
  sourcesAria: "Account sources",
  heatmapAria: "Sample holdings momentum",
} as const;
