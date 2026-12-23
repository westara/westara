/** Relative path constants — marketing site vs product (captain-web). */

/** Pages owned by apps/marketing-web (public website). */
export const MARKETING_PATHS = {
  home: "/",
  /** Features by job: what Westara can do, per plan. */
  features: "/features",
  plans: "/plans",
  help: "/help",
  /** Public MCP developer note. No sign-in. */
  developers: "/developers",
  /** Security and privacy overview. */
  security: "/security",
  /** Public press kit (logos, colors, naming). Legacy `/brand` redirects here. */
  press: "/press",
  /** Sample household story. Figures are labelled Beispieldaten. */
  sampleHousehold: "/sample-household",
  /** DE SEO landing page: Haushaltsbuch App. */
  haushaltsbuchApp: "/haushaltsbuch-app",
  /** EN-only SEO category page: net worth tracker for households in Europe. */
  netWorthTrackerEurope: "/net-worth-tracker-europe",
  /** 11-locale SEO category page: privacy-first personal finance in Europe. */
  privacyFirstPersonalFinanceEurope: "/privacy-first-personal-finance-europe",
  /** Shipped-changes list. Newest first. */
  news: "/news",
  /** Public changelog. `/news` redirects here. */
  changelog: "/changelog",
  privacy: "/privacy",
  imprint: "/imprint",
  terms: "/terms",
  /** Contact form. `/kontakt` redirects here. */
  contact: "/contact",
  /** Sharer page. Personal invite links stay on /einladung. */
  recommend: "/recommend",
} as const;

export type MarketingPageId = keyof typeof MARKETING_PATHS;

/** Auth, product app, and checkout live on the product app — never on marketing-web. */
export const PRODUCT_PATHS = {
  login: "/login",
  signUp: "/sign-up",
  register: "/register",
  verifyEmail: "/verify-email",
  welcome: "/welcome",
  help: "/help",
  plans: "/plans",
  bridge: "/bridge",
  /** @deprecated Use `billing` — household is collaboration only. */
  householdUsage: "/settings/billing",
  billing: "/settings/billing",
  household: "/settings/household",
  /** Public §312k cancellation. No login. */
  cancellation: "/kuendigen",
} as const;

export type ProductPathKey = keyof typeof PRODUCT_PATHS;

/** Default local product origin when env is unset (pnpm dev on :3003). */
export const DEFAULT_PRODUCT_APP_ORIGIN = "http://localhost:3003";

/** Default local marketing origin (pnpm --filter @captain/marketing-web dev). */
export const DEFAULT_MARKETING_SITE_ORIGIN = "http://localhost:3004";
