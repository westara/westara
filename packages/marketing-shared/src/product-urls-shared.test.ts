import { describe, expect, it } from "vitest";

import {
  joinOriginPath,
  normalizeOrigin,
  resolveProductAppOrigin,
} from "./origins-shared";
import {
  parseProductSignUpPlanQuery,
  productHelpUrl,
  productHouseholdUpgradeUrl,
  productLoginUrl,
  productSignUpUrl,
  sanitizeAuthSource,
  sanitizeFirstPartyToken,
  sanitizeProductAuthHandoffQuery,
} from "./product-urls-shared";

describe("origins-shared", () => {
  it("normalizes origins and strips paths", () => {
    expect(normalizeOrigin("https://app.example.com/extra")).toBe(
      "https://app.example.com",
    );
    expect(normalizeOrigin("http://localhost:3003/")).toBe(
      "http://localhost:3003",
    );
    expect(normalizeOrigin("")).toBe("");
    expect(normalizeOrigin("not a url")).toBe("");
  });

  it("resolves product origin with fallback", () => {
    expect(resolveProductAppOrigin(undefined)).toBe("http://localhost:3003");
    expect(resolveProductAppOrigin("https://app.example.com")).toBe(
      "https://app.example.com",
    );
  });

  it("joins relative when origin empty", () => {
    expect(joinOriginPath("", "/login")).toBe("/login");
    expect(joinOriginPath("", "/login", { callbackUrl: "/bridge" })).toBe(
      "/login?callbackUrl=%2Fbridge",
    );
  });
});

describe("product-urls-shared", () => {
  const origin = "https://app.example.com";

  it("builds login and sign-up deep links", () => {
    expect(productLoginUrl(origin)).toBe("https://app.example.com/login");
    expect(productLoginUrl(origin, { callbackUrl: "/bridge" })).toBe(
      "https://app.example.com/login?callbackUrl=%2Fbridge",
    );
    expect(productSignUpUrl(origin)).toBe("https://app.example.com/sign-up");
    expect(
      productSignUpUrl(origin, { plan: "saas_free", source: "marketing_site" }),
    ).toBe("https://app.example.com/sign-up?plan=free&source=marketing_site");
    expect(
      productSignUpUrl(origin, { plan: "saas_pro", source: "marketing_site" }),
    ).toBe("https://app.example.com/sign-up?plan=solo&source=marketing_site");
    expect(
      productSignUpUrl(origin, {
        plan: "family",
        source: "marketing_site",
        theme: "dark",
      }),
    ).toBe(
      "https://app.example.com/sign-up?plan=family&source=marketing_site&theme=dark",
    );
  });

  it("hands off theme preference on auth deep links", () => {
    expect(productLoginUrl(origin, { theme: "light" })).toBe(
      "https://app.example.com/login?theme=light",
    );
    expect(
      productSignUpUrl(origin, { theme: "dark", callbackUrl: "/bridge" }),
    ).toBe("https://app.example.com/sign-up?callbackUrl=%2Fbridge&theme=dark");
    expect(productLoginUrl(origin, { theme: "nope" })).toBe(
      "https://app.example.com/login",
    );
    expect(productLoginUrl(origin, { theme: "light", locale: "de" })).toBe(
      "https://app.example.com/login?theme=light&locale=de",
    );
    expect(productSignUpUrl(origin, { theme: "light", locale: "de" })).toBe(
      "https://app.example.com/sign-up?theme=light&locale=de",
    );
  });

  it("builds household upgrade deep links for checkout on product", () => {
    expect(
      productHouseholdUpgradeUrl(origin, {
        plan: "saas_pro",
        source: "plans_page",
      }),
    ).toBe(
      "https://app.example.com/settings/billing?plan=solo&source=plans_page",
    );
    expect(
      productHouseholdUpgradeUrl(origin, {
        plan: "saas_family",
        source: "marketing_site",
      }),
    ).toContain("plan=family");
  });

  it("builds help deep links", () => {
    expect(productHelpUrl(origin, { q: "grok-privacy" })).toBe(
      "https://app.example.com/help?q=grok-privacy",
    );
  });

  it("parses plan aliases onto wire values", () => {
    expect(parseProductSignUpPlanQuery("saas_free")).toBe("free");
    expect(parseProductSignUpPlanQuery("FREE")).toBe("free");
    expect(parseProductSignUpPlanQuery("pro")).toBe("solo");
    expect(parseProductSignUpPlanQuery("saas_pro")).toBe("solo");
    expect(parseProductSignUpPlanQuery("saas_family")).toBe("family");
    expect(parseProductSignUpPlanQuery("nope")).toBeNull();
  });

  it("sanitizes first-party ref/code and utm handoff", () => {
    expect(sanitizeFirstPartyToken("Partner_01")).toBe("partner_01");
    expect(sanitizeFirstPartyToken("../x")).toBeUndefined();
    expect(sanitizeFirstPartyToken("has space")).toBeUndefined();
    expect(sanitizeFirstPartyToken("a".repeat(33))).toBeUndefined();
    expect(sanitizeAuthSource("marketing_site")).toBe("marketing_site");
    expect(sanitizeAuthSource("Nope!")).toBeUndefined();

    const handoff = sanitizeProductAuthHandoffQuery(
      "utm_source=newsletter&utm_medium=email&ref=Partner_01&code=trial_34&utm_campaign=../x&evil=1",
    );
    expect(handoff).toEqual({
      ref: "partner_01",
      code: "trial_34",
      utm_source: "newsletter",
      utm_medium: "email",
    });
  });

  it("forwards sanitized handoff on sign-up and defaults source when plan is set", () => {
    expect(
      productSignUpUrl(origin, {
        plan: "solo",
        handoff: {
          ref: "alpha_1",
          code: "SAVE20",
          utm_source: "ad",
          utm_campaign: "spring-26",
        },
      }),
    ).toBe(
      "https://app.example.com/sign-up?plan=solo&source=marketing_site&ref=alpha_1&code=save20&utm_source=ad&utm_campaign=spring-26",
    );
  });
});
