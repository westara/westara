import { describe, expect, it } from "vitest";

import {
  buildOpsTenantDetailPath,
  buildOpsTenantSupportPath,
  isOpsTenantPaidBrowseRow,
  parseOpsTenantDetailTab,
} from "@/lib/ops/tenant-search-shared";

describe("isOpsTenantPaidBrowseRow", () => {
  it("excludes Free, Sovereign Full, unpaid trials, and comped grants", () => {
    expect(
      isOpsTenantPaidBrowseRow({
        planId: "saas_free",
        billingMode: "none",
        subscriptionStatus: null,
      }),
    ).toBe(false);
    expect(
      isOpsTenantPaidBrowseRow({
        planId: "saas_free",
        billingMode: "subscription",
        subscriptionStatus: null,
      }),
    ).toBe(false);
    expect(
      isOpsTenantPaidBrowseRow({
        planId: "sovereign_full",
        billingMode: "none",
        subscriptionStatus: null,
      }),
    ).toBe(false);
    expect(
      isOpsTenantPaidBrowseRow({
        planId: "saas_pro",
        billingMode: "trial",
        subscriptionStatus: "trial",
      }),
    ).toBe(false);
    expect(
      isOpsTenantPaidBrowseRow({
        planId: "saas_pro",
        billingMode: "subscription",
        subscriptionStatus: "trialing",
      }),
    ).toBe(false);
    expect(
      isOpsTenantPaidBrowseRow({
        planId: "saas_family",
        billingMode: "comped",
        subscriptionStatus: null,
      }),
    ).toBe(false);
    expect(
      isOpsTenantPaidBrowseRow({
        planId: "saas_pro",
        billingMode: "subscription",
        subscriptionStatus: "canceled",
      }),
    ).toBe(false);
    expect(
      isOpsTenantPaidBrowseRow({
        planId: "saas_pro",
        billingMode: "subscription",
        subscriptionStatus: "unpaid",
      }),
    ).toBe(false);
    expect(
      isOpsTenantPaidBrowseRow({
        planId: "saas_pro",
        billingMode: "subscription",
        subscriptionStatus: "incomplete",
      }),
    ).toBe(false);
    expect(
      isOpsTenantPaidBrowseRow({
        planId: "saas_pro",
        billingMode: "none",
        subscriptionStatus: null,
      }),
    ).toBe(false);
  });

  it("includes paid Solo, Family, BTCPay, and Sovereign Supporter rows", () => {
    expect(
      isOpsTenantPaidBrowseRow({
        planId: "saas_pro",
        billingMode: "subscription",
        subscriptionStatus: "active",
      }),
    ).toBe(true);
    expect(
      isOpsTenantPaidBrowseRow({
        planId: "saas_family",
        billingMode: "subscription",
        subscriptionStatus: "past_due",
      }),
    ).toBe(true);
    expect(
      isOpsTenantPaidBrowseRow({
        planId: "saas_pro",
        billingMode: "one_time",
        subscriptionStatus: null,
        paymentMethod: "btcpay",
      }),
    ).toBe(true);
    expect(
      isOpsTenantPaidBrowseRow({
        planId: "sovereign_supporter",
        billingMode: "donation",
        subscriptionStatus: null,
      }),
    ).toBe(true);
  });
});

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
