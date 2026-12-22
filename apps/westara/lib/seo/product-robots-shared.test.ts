import { describe, expect, it } from "vitest";

import {
  PRODUCT_CRAWLER_PUBLIC_PATHS,
  PRODUCT_OPS_ROBOTS,
  PRODUCT_PAGE_ROBOTS,
  PRODUCT_ROBOTS_TXT_RULES,
} from "./product-robots-shared";

describe("product robots policy", () => {
  it("noindexes product pages but still follows outbound links", () => {
    expect(PRODUCT_PAGE_ROBOTS.index).toBe(false);
    expect(PRODUCT_PAGE_ROBOTS.follow).toBe(true);
  });

  it("hard-blocks ops from index and follow", () => {
    expect(PRODUCT_OPS_ROBOTS.index).toBe(false);
    expect(PRODUCT_OPS_ROBOTS.follow).toBe(false);
  });

  it("disallows private vault/ops/api prefixes, not the whole host", () => {
    const disallow = PRODUCT_ROBOTS_TXT_RULES.disallow;
    expect(disallow).toContain("/ops");
    expect(disallow).toContain("/api/");
    expect(disallow).toContain("/bridge");
    // Must stay crawlable so Google can honor noindex on auth pages
    expect(disallow).not.toContain("/");
    expect(disallow).not.toContain("/login");
  });

  it("exposes robots.txt as a crawler public path", () => {
    expect(PRODUCT_CRAWLER_PUBLIC_PATHS).toContain("/robots.txt");
  });
});
