/**
 * Pure SEO contracts for marketing-web (and product cutover docs).
 * No React / Next / process.env — callers pass origins and copy.
 *
 * Locale strategy: English is the bare path and x-default. German is `/de/…`.
 * hreflang lists those two. The other catalog languages are public paths with
 * noindex until that market launches. `?locale=` 301s to the clean path.
 */

import type { HelpContentPayload } from "./help-content-shared";
import type { MarketingLegalOperator } from "./legal-content-shared";
import { PRODUCTION_MARKETING_ORIGIN } from "./legal-urls-shared";
import {
  DE_ONLY_HELP_PATHS,
  MARKETING_INDEXABLE_LOCALES,
  marketingIndexableSitemapPaths,
  marketingPublicPath,
} from "./locale-path-shared";
import { MARKETING_LOCALES, parseMarketingLocale } from "./locale-shared";
import { joinOriginPath, normalizeOrigin } from "./origins-shared";
import {
  DEFAULT_MARKETING_SITE_ORIGIN,
  MARKETING_PATHS,
  type MarketingPageId,
} from "./paths-shared";
import { MARKETING_PLANS_PAGE } from "./plans-content-shared";

/** Public OG / social share image (under marketing `public/`). */
export const MARKETING_OG_IMAGE_PATH = "/brand/og-default.jpg";
export const MARKETING_OG_IMAGE_WIDTH = 1200;
export const MARKETING_OG_IMAGE_HEIGHT = 630;

/** Social image object for Next metadata. Callers pass the versioned asset URL. */
export function marketingSocialImage(url: string, alt: string) {
  return {
    url,
    width: MARKETING_OG_IMAGE_WIDTH,
    height: MARKETING_OG_IMAGE_HEIGHT,
    alt,
  };
}

/**
 * Indexable marketing paths for sitemap + robots discoverability.
 * Keep in sync with `MARKETING_PATHS` pages that should appear in search.
 */
export const MARKETING_SITEMAP_ENTRIES: ReadonlyArray<{
  page: MarketingPageId;
  path: string;
  changeFrequency: "weekly" | "monthly";
  priority: number;
}> = [
  {
    page: "home",
    path: MARKETING_PATHS.home,
    changeFrequency: "weekly",
    priority: 1,
  },
  {
    page: "features",
    path: MARKETING_PATHS.features,
    changeFrequency: "monthly",
    priority: 0.9,
  },
  {
    page: "plans",
    path: MARKETING_PATHS.plans,
    changeFrequency: "weekly",
    priority: 0.9,
  },
  {
    page: "help",
    path: MARKETING_PATHS.help,
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    page: "developers",
    path: MARKETING_PATHS.developers,
    changeFrequency: "monthly",
    priority: 0.4,
  },
  {
    page: "security",
    path: MARKETING_PATHS.security,
    changeFrequency: "monthly",
    priority: 0.6,
  },
  {
    page: "press",
    path: MARKETING_PATHS.press,
    changeFrequency: "monthly",
    priority: 0.4,
  },
  {
    page: "sampleHousehold",
    path: MARKETING_PATHS.sampleHousehold,
    changeFrequency: "monthly",
    priority: 0.6,
  },
  {
    page: "haushaltsbuchApp",
    path: MARKETING_PATHS.haushaltsbuchApp,
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    page: "netWorthTrackerEurope",
    path: MARKETING_PATHS.netWorthTrackerEurope,
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    page: "privacyFirstPersonalFinanceEurope",
    path: MARKETING_PATHS.privacyFirstPersonalFinanceEurope,
    changeFrequency: "monthly",
    priority: 0.8,
  },
  {
    page: "news",
    path: MARKETING_PATHS.news,
    changeFrequency: "weekly",
    priority: 0.5,
  },
  {
    page: "changelog",
    path: MARKETING_PATHS.changelog,
    changeFrequency: "weekly",
    priority: 0.5,
  },
  {
    page: "privacy",
    path: MARKETING_PATHS.privacy,
    changeFrequency: "monthly",
    priority: 0.4,
  },
  {
    page: "imprint",
    path: MARKETING_PATHS.imprint,
    changeFrequency: "monthly",
    priority: 0.4,
  },
  {
    page: "terms",
    path: MARKETING_PATHS.terms,
    changeFrequency: "monthly",
    priority: 0.4,
  },
  {
    page: "recommend",
    path: MARKETING_PATHS.recommend,
    changeFrequency: "monthly",
    priority: 0.5,
  },
  {
    page: "contact",
    path: MARKETING_PATHS.contact,
    changeFrequency: "monthly",
    priority: 0.4,
  },
] as const;

/** Locales emitted in hreflang. The other nine stay noindex until launch. */
export const MARKETING_HREFLANG_LOCALES = MARKETING_INDEXABLE_LOCALES;

export type MarketingHreflangLocale =
  (typeof MARKETING_HREFLANG_LOCALES)[number];

export function isMarketingHreflangLocale(
  value: string | null | undefined,
): value is MarketingHreflangLocale {
  return (
    value != null &&
    (MARKETING_HREFLANG_LOCALES as readonly string[]).includes(value)
  );
}

/** German-only landing: no English twin, so no hreflang pair. */
const MARKETING_HREFLANG_EXCLUDED: readonly MarketingPageId[] = [
  "haushaltsbuchApp",
  "netWorthTrackerEurope",
  "news",
];

export function marketingPageHasHreflang(page: MarketingPageId): boolean {
  return !MARKETING_HREFLANG_EXCLUDED.includes(page);
}

/** `/de/news` for German, the bare path for English. */
export function marketingLocalizedPath(
  path: string,
  locale: MarketingHreflangLocale,
): string {
  return marketingPublicPath(path, locale);
}

/**
 * hreflang map, relative paths.
 * English and x-default share the bare path. German is `/de/…`.
 */
export function marketingHreflangAlternates(
  path: string,
): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const locale of MARKETING_HREFLANG_LOCALES) {
    languages[locale] = marketingLocalizedPath(path, locale);
  }
  languages["x-default"] = marketingPublicPath(path, "en");
  return languages;
}

/** The home page is indexable in all 11 catalog languages. */
export const MARKETING_HOME_LOCALES = MARKETING_LOCALES;

/** hreflang map for the home page: all 11 languages, x-default is `/`. */
export function marketingHomeHreflangAlternates(): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const locale of MARKETING_HOME_LOCALES) {
    languages[locale] = marketingPublicPath(MARKETING_PATHS.home, locale);
  }
  languages["x-default"] = marketingPublicPath(MARKETING_PATHS.home, "en");
  return languages;
}

/**
 * Home robots, every language. Indexable on an indexable (production) host;
 * `?palette=` / `?app=` previews and other hosts never.
 * Page robots replace the layout's, which is noindex for non-en/de.
 */
export function marketingHomeRobots(input: {
  preview: boolean;
  hostIndexable: boolean;
}): { index: boolean; follow: boolean } {
  const indexable = input.hostIndexable && !input.preview;
  return { index: indexable, follow: indexable };
}

/**
 * Help pages listed in the sitemap besides /help: core categories and
 * high-intent guides. English and German, with hreflang.
 * The retired /help/connect-bank-finapi 308s and stays out.
 */
export const MARKETING_HELP_SITEMAP_SLUGS = [
  "banking",
  "investments",
  "connect-bank",
  "import-csv-camt",
  "export-my-data",
  "ai-credits",
] as const;

/** Bare help paths for the sitemap (`/help/banking`, …). */
export function marketingHelpSitemapBasePaths(): string[] {
  return MARKETING_HELP_SITEMAP_SLUGS.map(
    (slug) => `${MARKETING_PATHS.help}/${slug}`,
  );
}

/**
 * Canonical and hreflang for one help category or article (`/help/{slug}`).
 * The canonical is the page's own locale path (`/de/help/connect-bank` names
 * itself). hreflang (en, de, x-default) only for indexable locales, and not
 * for German-only help articles, which have no English twin.
 */
export function marketingHelpPageAlternates(
  slug: string,
  locale: string | null | undefined,
): {
  canonical: string;
  languages?: Record<string, string>;
  types: { "text/plain": string };
} {
  const path = `${MARKETING_PATHS.help}/${slug}`;
  const canonical = marketingPublicPath(path, locale);
  const hasTwin = !DE_ONLY_HELP_PATHS.some((entry) => entry === path);
  const indexable = MARKETING_INDEXABLE_LOCALES.some(
    (entry) => entry === (parseMarketingLocale(locale) ?? "en"),
  );
  const types = { "text/plain": "/llms.txt" };
  return indexable && hasTwin
    ? { canonical, languages: marketingHreflangAlternates(path), types }
    : { canonical, types };
}

/** Absolute indexable URLs for one marketing origin (sitemap and IndexNow). */
export function marketingIndexablePaths(): string[] {
  return [
    ...MARKETING_SITEMAP_ENTRIES.flatMap((entry) =>
      marketingIndexableSitemapPaths(entry.path, entry.page),
    ),
    ...marketingHelpSitemapBasePaths().flatMap((path) =>
      MARKETING_INDEXABLE_LOCALES.map((locale) =>
        marketingPublicPath(path, locale),
      ),
    ),
  ];
}

/** Google FAQ rich-result practical cap (keep payload lean). */
export const MARKETING_FAQ_JSON_LD_MAX_ITEMS = 40;

export type JsonLdNode = Record<string, unknown>;

export type FaqEntity = {
  question: string;
  answer: string;
};

/** Resolve absolute marketing origin for sitemap/robots/JSON-LD. */
export function resolveMarketingSeoOrigin(
  envValue: string | null | undefined,
  options?: {
    nodeEnv?: string | null;
    /** When production and env unset, prefer www (not localhost). */
    productionFallback?: string;
    developmentFallback?: string;
  },
): string {
  const configured = normalizeOrigin(envValue);
  if (configured) return configured;

  const nodeEnv = options?.nodeEnv ?? "";
  if (nodeEnv === "development") {
    return (
      normalizeOrigin(options?.developmentFallback) ||
      DEFAULT_MARKETING_SITE_ORIGIN
    );
  }

  return (
    normalizeOrigin(options?.productionFallback) || PRODUCTION_MARKETING_ORIGIN
  );
}

/** Absolute URL for a marketing path (always starts with origin). */
export function marketingSeoUrl(origin: string, path: string): string {
  const base = normalizeOrigin(origin) || PRODUCTION_MARKETING_ORIGIN;
  // Prefer no trailing slash on home so sitemap matches Next.js self-canonical.
  if (path === "/" || path === "") {
    return base;
  }
  return joinOriginPath(base, path.startsWith("/") ? path : `/${path}`);
}

/** Self-canonical path for Next.js Metadata (relative to metadataBase). */
export function marketingCanonicalPath(page: MarketingPageId): string {
  const path = MARKETING_PATHS[page];
  return path === "/" ? "/" : path;
}

/** Collapse whitespace / newlines for JSON-LD text fields. */
export function normalizeJsonLdText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function flattenHelpFaqEntities(
  payload: HelpContentPayload,
  maxItems: number = MARKETING_FAQ_JSON_LD_MAX_ITEMS,
): FaqEntity[] {
  const out: FaqEntity[] = [];
  for (const section of payload.sections) {
    for (const item of section.items) {
      const question = normalizeJsonLdText(item.question);
      const answer = normalizeJsonLdText(item.answer);
      if (!question || !answer) continue;
      out.push({ question, answer });
      if (out.length >= maxItems) return out;
    }
  }
  return out;
}

export function flattenSimpleFaqEntities(
  items: ReadonlyArray<{ question: string; answer: string }>,
  maxItems: number = MARKETING_FAQ_JSON_LD_MAX_ITEMS,
): FaqEntity[] {
  const out: FaqEntity[] = [];
  for (const item of items) {
    const question = normalizeJsonLdText(item.question);
    const answer = normalizeJsonLdText(item.answer);
    if (!question || !answer) continue;
    out.push({ question, answer });
    if (out.length >= maxItems) return out;
  }
  return out;
}

function postalAddressFromOperator(
  op: MarketingLegalOperator,
): JsonLdNode | undefined {
  if (op.addressLines.length === 0) return undefined;
  // German operator default: street, postal+city, country
  const street = op.addressLines[0];
  const localityLine = op.addressLines[1] ?? "";
  const countryLine = (op.addressLines[2] ?? "").toLowerCase();
  const postalMatch = localityLine.match(/^(\d{4,5})\s+(.+)$/);
  // schema.org prefers ISO-3166 country codes
  const addressCountry =
    !countryLine ||
    countryLine.includes("deutschland") ||
    countryLine.includes("germany") ||
    countryLine === "de"
      ? "DE"
      : op.addressLines[2];
  return {
    "@type": "PostalAddress",
    streetAddress: street,
    ...(postalMatch
      ? {
          postalCode: postalMatch[1],
          addressLocality: postalMatch[2],
        }
      : localityLine
        ? { addressLocality: localityLine }
        : {}),
    addressCountry,
  };
}

export function buildOrganizationJsonLd(input: {
  origin: string;
  name: string;
  description: string;
  operator: MarketingLegalOperator;
  logoPath?: string;
  /** Product brand entity (e.g. Westara Software) — distinct from fashion SERPs. */
  softwareName?: string;
  /** Only profiles that really exist; omitted when empty. */
  sameAs?: ReadonlyArray<string>;
}): JsonLdNode {
  const url = marketingSeoUrl(input.origin, "/");
  const logo = marketingSeoUrl(
    input.origin,
    input.logoPath ?? "/brand/westara-mark.png",
  );
  const address = postalAddressFromOperator(input.operator);
  const softwareName = input.softwareName?.trim() || "Westara Software";

  return {
    "@type": "Organization",
    "@id": `${url}#organization`,
    name: input.operator.operatorName,
    legalName: input.operator.operatorName,
    alternateName: [softwareName, input.name],
    brand: {
      "@type": "Brand",
      name: softwareName,
      alternateName: [input.name],
    },
    url,
    description: normalizeJsonLdText(input.description),
    email: input.operator.email,
    ...(input.operator.partners.length > 0
      ? {
          founder: input.operator.partners.map((name) => ({
            "@type": "Person",
            name,
          })),
        }
      : {}),
    ...(input.sameAs && input.sameAs.length > 0
      ? { sameAs: [...input.sameAs] }
      : {}),
    logo: {
      "@type": "ImageObject",
      url: logo,
    },
    ...(address ? { address, location: address } : {}),
    areaServed: [
      { "@type": "Country", name: "Germany" },
      { "@type": "AdministrativeArea", name: "European Union" },
    ],
    knowsAbout: [
      "SaaS",
      "portfolio management software",
      "wealth management software",
      "household budget software",
      "budget software",
      "Germany",
    ],
  };
}

export function buildWebSiteJsonLd(input: {
  origin: string;
  name: string;
  description: string;
  inLanguage?: string | string[];
}): JsonLdNode {
  const url = marketingSeoUrl(input.origin, "/");
  return {
    "@type": "WebSite",
    "@id": `${url}#website`,
    name: input.name,
    url,
    description: normalizeJsonLdText(input.description),
    publisher: { "@id": `${url}#organization` },
    inLanguage: input.inLanguage ?? ["en"],
  };
}

export function buildFaqPageJsonLd(input: {
  pageUrl: string;
  entities: ReadonlyArray<FaqEntity>;
}): JsonLdNode | null {
  if (input.entities.length === 0) return null;
  return {
    "@type": "FAQPage",
    "@id": `${input.pageUrl}#faq`,
    url: input.pageUrl,
    mainEntity: input.entities.map((entity) => ({
      "@type": "Question",
      name: entity.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: entity.answer,
      },
    })),
  };
}

export type SoftwareOfferInput = {
  name: string;
  /** Numeric price string, e.g. "0" or "12.99" — omit when unknown. */
  price?: string;
  priceCurrency?: string;
  description?: string;
  url?: string;
};

const DEFAULT_SOFTWARE_FEATURE_LIST = [
  "Net worth tracking across accounts, investments, real assets, and liabilities",
  "Household budget with monthly income, expenses, and category tracking",
  "Multi-currency support (EUR, USD, CHF, GBP, CAD)",
  "CSV and CAMT.053 bank statement import",
  "eToro read-only API sync and Interactive Brokers (IBKR) import",
  "Shared household workspace for up to 6 people with individual logins",
  "Read-only MCP server (OAuth 2.1 with PKCE) for external AI clients",
  "Full data export and account deletion at any time",
] as const;

export function buildSoftwareApplicationJsonLd(input: {
  origin: string;
  name: string;
  description: string;
  applicationCategory?: string;
  operatingSystem?: string;
  offers: ReadonlyArray<SoftwareOfferInput>;
  inLanguage?: string | string[];
  softwareVersion?: string;
  screenshot?: string;
  featureList?: ReadonlyArray<string>;
  countriesSupported?: string | ReadonlyArray<string>;
}): JsonLdNode {
  const url = marketingSeoUrl(input.origin, MARKETING_PATHS.plans);
  const offers = input.offers.map((offer) => ({
    "@type": "Offer" as const,
    name: offer.name,
    ...(offer.price != null
      ? {
          price: offer.price,
          priceCurrency: offer.priceCurrency ?? "EUR",
        }
      : {}),
    ...(offer.description
      ? { description: normalizeJsonLdText(offer.description) }
      : {}),
    url: offer.url ?? url,
    availability: "https://schema.org/InStock",
  }));

  const softwareName = input.name.includes("Software")
    ? input.name
    : `${input.name} Software`.replace(/ Software Software$/, " Software");
  const hasFreeOffer = input.offers.some((offer) => offer.price === "0");

  return {
    "@type": "SoftwareApplication",
    "@id": `${url}#app`,
    name: softwareName,
    alternateName: ["Westara"],
    description: normalizeJsonLdText(input.description),
    url,
    applicationCategory: input.applicationCategory ?? "FinanceApplication",
    operatingSystem: input.operatingSystem ?? "Web",
    browserRequirements: "Requires JavaScript. Modern browser.",
    isAccessibleForFree: hasFreeOffer,
    countriesSupported: input.countriesSupported ?? ["DE", "AT", "CH", "EU"],
    featureList: input.featureList ?? [...DEFAULT_SOFTWARE_FEATURE_LIST],
    ...(input.softwareVersion
      ? { softwareVersion: input.softwareVersion }
      : {}),
    ...(input.screenshot ? { screenshot: input.screenshot } : {}),
    inLanguage: input.inLanguage ?? ["en"],
    offers: offers.length === 1 ? offers[0] : offers,
    provider: {
      "@id": `${marketingSeoUrl(input.origin, "/")}#organization`,
    },
  };
}

/** @graph wrapper for one or more schema.org nodes. */
export function buildJsonLdGraph(
  nodes: ReadonlyArray<JsonLdNode | null | undefined>,
): JsonLdNode {
  const graph = nodes.filter((node): node is JsonLdNode => Boolean(node));
  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}

export type BreadcrumbItem = {
  name: string;
  path: string;
};

/**
 * BreadcrumbList for non-home story pages (Home → current).
 * Helps Google render URL breadcrumbs in results.
 */
export function buildBreadcrumbListJsonLd(input: {
  origin: string;
  items: ReadonlyArray<BreadcrumbItem>;
}): JsonLdNode | null {
  if (input.items.length === 0) return null;
  return {
    "@type": "BreadcrumbList",
    "@id": `${marketingSeoUrl(input.origin, input.items[input.items.length - 1]?.path ?? "/")}#breadcrumb`,
    itemListElement: input.items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: normalizeJsonLdText(item.name),
      item: marketingSeoUrl(input.origin, item.path),
    })),
  };
}

/** Home → leaf breadcrumb trail for a marketing page id. */
export function marketingPageBreadcrumbs(
  page: MarketingPageId,
  labels: { home: string; leaf: string },
): BreadcrumbItem[] {
  if (page === "home") {
    return [{ name: labels.home, path: MARKETING_PATHS.home }];
  }
  return [
    { name: labels.home, path: MARKETING_PATHS.home },
    { name: labels.leaf, path: MARKETING_PATHS[page] },
  ];
}

export function buildMarketingHomeJsonLd(input: {
  origin: string;
  name: string;
  description: string;
  operator: MarketingLegalOperator;
  softwareName?: string;
  offers?: ReadonlyArray<SoftwareOfferInput>;
  inLanguage?: string | string[];
  /** Root layout already emits Organization on every page — pass false there. */
  includeOrganization?: boolean;
  /** Localized home path: `/`, `/de`, … Defaults to `/`. */
  homePath?: string;
  /** Live home FAQ items for FAQPage structured data. */
  faq?: ReadonlyArray<{ question: string; answer: string }>;
  softwareVersion?: string;
  screenshot?: string;
}): JsonLdNode {
  const softwareName = input.softwareName?.trim() || "Westara Software";
  const homeUrl = marketingSeoUrl(input.origin, input.homePath ?? "/");
  const inLanguage = input.inLanguage ?? "en";
  const org = buildOrganizationJsonLd({
    ...input,
    softwareName,
  });
  const site = buildWebSiteJsonLd({
    origin: input.origin,
    name: softwareName,
    description: input.description,
    inLanguage,
  });
  const app = buildSoftwareApplicationJsonLd({
    origin: input.origin,
    name: softwareName,
    description: input.description,
    applicationCategory: "FinanceApplication",
    offers: input.offers ?? marketingPlanOffersForJsonLd(input.origin),
    inLanguage,
    softwareVersion: input.softwareVersion,
    screenshot: input.screenshot,
  });
  // Home URL for SoftwareApplication (plans still use /plans)
  const homeApp = {
    ...app,
    "@id": `${homeUrl}#software`,
    url: homeUrl,
  };
  const faq = input.faq?.length
    ? buildFaqPageJsonLd({ pageUrl: homeUrl, entities: input.faq })
    : null;
  return buildJsonLdGraph([
    input.includeOrganization === false ? null : org,
    site,
    homeApp,
    faq,
  ]);
}

/** Organization graph for the root layout (identity = Impressum operator). */
export function buildMarketingOrganizationJsonLd(input: {
  origin: string;
  name: string;
  description: string;
  operator: MarketingLegalOperator;
  softwareName?: string;
  logoPath?: string;
  sameAs?: ReadonlyArray<string>;
}): JsonLdNode {
  return buildJsonLdGraph([buildOrganizationJsonLd(input)]);
}

export function buildMarketingHelpJsonLd(input: {
  origin: string;
  payload: HelpContentPayload;
  breadcrumbHomeLabel?: string;
  breadcrumbLeafLabel?: string;
}): JsonLdNode | null {
  const pageUrl = marketingSeoUrl(input.origin, MARKETING_PATHS.help);
  const entities = flattenHelpFaqEntities(input.payload);
  const faq = buildFaqPageJsonLd({ pageUrl, entities });
  if (!faq) return null;
  const crumbs = buildBreadcrumbListJsonLd({
    origin: input.origin,
    items: marketingPageBreadcrumbs("help", {
      home: input.breadcrumbHomeLabel ?? "Home",
      leaf: input.breadcrumbLeafLabel ?? "Help",
    }),
  });
  return buildJsonLdGraph([faq, crumbs]);
}

export function buildMarketingPlansJsonLd(input: {
  origin: string;
  name: string;
  description: string;
  offers: ReadonlyArray<SoftwareOfferInput>;
  faq: ReadonlyArray<{ question: string; answer: string }>;
  breadcrumbHomeLabel?: string;
  breadcrumbLeafLabel?: string;
  inLanguage?: string | string[];
}): JsonLdNode {
  const pageUrl = marketingSeoUrl(input.origin, MARKETING_PATHS.plans);
  const app = buildSoftwareApplicationJsonLd({
    origin: input.origin,
    name: input.name,
    description: input.description,
    offers: input.offers,
    inLanguage: input.inLanguage ?? "en",
  });
  const faq = buildFaqPageJsonLd({
    pageUrl,
    entities: flattenSimpleFaqEntities(input.faq),
  });
  const crumbs = buildBreadcrumbListJsonLd({
    origin: input.origin,
    items: marketingPageBreadcrumbs("plans", {
      home: input.breadcrumbHomeLabel ?? "Home",
      leaf: input.breadcrumbLeafLabel ?? "Plans",
    }),
  });
  return buildJsonLdGraph([app, faq, crumbs]);
}

/** Legal / secondary pages: BreadcrumbList only (content is prose). */
export function buildMarketingLegalJsonLd(input: {
  origin: string;
  page: Exclude<MarketingPageId, "home">;
  homeLabel?: string;
  leafLabel: string;
}): JsonLdNode {
  const crumbs = buildBreadcrumbListJsonLd({
    origin: input.origin,
    items: marketingPageBreadcrumbs(input.page, {
      home: input.homeLabel ?? "Home",
      leaf: input.leafLabel,
    }),
  });
  return buildJsonLdGraph([crumbs]);
}

/**
 * Monthly list price as a schema.org number string, parsed from the same
 * catalog line /plans renders ("€12.99/mo · …", "12,99 €/Mon.", "€0").
 */
export function planMonthlyPriceForJsonLd(priceLine: string): string | null {
  const monthly = priceLine.split("·")[0] ?? "";
  const match = monthly.match(/(\d+(?:[.,]\d{1,2})?)/);
  if (!match?.[1]) return null;
  const value = Number(match[1].replace(",", "."));
  if (!Number.isFinite(value)) return null;
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

/**
 * Free/paid offer rows for SoftwareApplication JSON-LD (EUR, no VAT).
 * Prices come from the /plans catalog (`MARKETING_PLANS_PAGE`) so they never drift.
 */
export function marketingPlanOffersForJsonLd(
  origin: string,
): SoftwareOfferInput[] {
  const plansUrl = marketingSeoUrl(origin, MARKETING_PATHS.plans);
  return MARKETING_PLANS_PAGE.plans.map((plan) => {
    const price = planMonthlyPriceForJsonLd(plan.priceFallback);
    return {
      name: plan.label,
      ...(price != null ? { price, priceCurrency: "EUR" } : {}),
      description: plan.description,
      url: plansUrl,
    };
  });
}
