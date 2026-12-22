import { describe, expect, it } from "vitest";

import {
  buildOpsTenantDetailPath,
  buildOpsTenantSupportPath,
  parseOpsTenantDetailTab,
} from "@/lib/ops/tenant-search-shared";

describe("parseOpsTenantDetailTab", () => {
  it("returns support and billing tabs when valid", () => {
    expect(parseOpsTenantDetailTab("support")).toBe("support");
    expect(parseOpsTenantDetailTab("billing")).toBe("billing");
  });

  it("defaults to overview for unknown or empty values", () => {
    expect(parseOpsTenantDetailTab(null)).toBe("overview");
    expect(parseOpsTenantDetailTab("")).toBe("overview");
    expect(parseOpsTenantDetailTab("invalid")).toBe("overview");
  });
});

describe("buildOpsTenantDetailPath", () => {
  it("omits overview tab from the URL", () => {
    expect(buildOpsTenantDetailPath("hh-1")).toBe("/ops/search/hh-1");
  });

  it("includes non-default tabs", () => {
    expect(buildOpsTenantDetailPath("hh-1", "billing")).toBe(
      "/ops/search/hh-1?tab=billing",
    );
  });
});

describe("buildOpsTenantSupportPath", () => {
  it("opens tenant search on the Support tab", () => {
    expect(buildOpsTenantSupportPath("hh-1")).toBe(
      "/ops/search/hh-1?tab=support",
    );
    expect(buildOpsTenantSupportPath("a b")).toBe(
      "/ops/search/a%20b?tab=support",
    );
  });
});
