/**
 * Product-host crawl policy (app.*).
 * Marketing (www) is the sole SEO property — product should not compete for index.
 *
 * Search Central: robots.txt manages crawl traffic; it is **not** how you hide pages
 * from Google. `Disallow` can still leave URLs in results without snippets, and
 * blocked URLs never see a `noindex` meta. Prefer:
 * 1) noindex on product pages (PRODUCT_PAGE_ROBOTS)
 * 2) disallow only private vault / ops / API prefixes (save crawl budget)
 * 3) allow public auth chrome so Googlebot can read noindex
 */

/** Next.js Metadata robots for all product pages (layout default). */
export const PRODUCT_PAGE_ROBOTS = {
  index: false,
  follow: true,
  googleBot: {
    index: false,
    follow: true,
  },
} as const;

/** Stronger ops / staff surfaces — do not follow either. */
export const PRODUCT_OPS_ROBOTS = {
  index: false,
  follow: false,
  noarchive: true,
  nosnippet: true,
  googleBot: {
    index: false,
    follow: false,
    noarchive: true,
    nosnippet: true,
  },
} as const;

/**
 * Private product prefixes — vault, ops, APIs.
 * Keep auth chrome (`/login`, `/sign-up`, …) crawlable so noindex is honored.
 * Mutable `string[]` for Next `MetadataRoute.Robots` (readonly tuples reject).
 */
export const PRODUCT_ROBOTS_TXT_DISALLOW: string[] = [
  "/ops",
  "/api/",
  "/bridge",
  "/fleet",
  "/budget",
  "/logbook",
  "/radar",
  "/accounts",
  "/import",
  "/reports",
  "/settings",
  "/intelligence",
  "/onboarding",
  "/setup",
];

/**
 * robots.txt rules for the product host.
 * Do **not** `Disallow: /` — that blocks discovery of noindex (Search Central).
 */
export const PRODUCT_ROBOTS_TXT_RULES: {
  userAgent: string;
  disallow: string[];
} = {
  userAgent: "*",
  disallow: PRODUCT_ROBOTS_TXT_DISALLOW,
};

/** Paths the auth proxy must leave open so robots.txt is crawlable. */
export const PRODUCT_CRAWLER_PUBLIC_PATHS = ["/robots.txt"] as const;
