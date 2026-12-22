import type { MetadataRoute } from "next";

import { PRODUCT_ROBOTS_TXT_RULES } from "@/lib/seo/product-robots-shared";

/**
 * Product host robots — not the SEO property (www is).
 * Disallow all crawl; pages also emit noindex via root layout metadata.
 * No sitemap here — marketing-web owns discovery.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: PRODUCT_ROBOTS_TXT_RULES,
  };
}
