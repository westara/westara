import { describe, expect, it } from "vitest";

import {
  buildMarketingCutoverRedirectUrl,
  buildSearchSuffixFromParams,
  isMarketingCutoverEnabled,
  isSameSiteOrigin,
  productLegacyPathForMarketingPage,
  resolveConfiguredMarketingSiteOrigin,
  shouldUsePermanentMarketingCutover,
} from "./cutover-shared";
import { marketingHomeUrl, marketingPlansUrl } from "./marketing-urls-shared";

describe("cutover-shared", () => {
  it("does not enable cutover when env is empty", () => {
    expect(isMarketingCutoverEnabled(undefined)).toBe(false);
    expect(isMarketingCutoverEnabled("")).toBe(false);
    expect(resolveConfiguredMarketingSiteOrigin(undefined)).toBeNull();
  });

  it("enables cutover for valid origins", () => {
    expect(isMarketingCutoverEnabled("https://www.example.com")).toBe(true);
    expect(
      resolveConfiguredMarketingSiteOrigin("https://www.example.com/"),
    ).toBe("https://www.example.com");
  });

  it("builds product → marketing redirect URLs", () => {
    expect(
      buildMarketingCutoverRedirectUrl("https://www.example.com", "/welcome"),
    ).toBe("https://www.example.com/");
    expect(
      buildMarketingCutoverRedirectUrl("https://www.example.com", "/plans"),
    ).toBe("https://www.example.com/plans");
    expect(
      buildMarketingCutoverRedirectUrl("https://www.example.com", "/help"),
    ).toBe("https://www.example.com/help");
    expect(buildMarketingCutoverRedirectUrl(undefined, "/welcome")).toBeNull();
    expect(
      buildMarketingCutoverRedirectUrl("https://www.example.com", "/login"),
    ).toBeNull();
  });

  it("preserves search and hash on cutover redirects", () => {
    expect(
      buildMarketingCutoverRedirectUrl("https://www.example.com", "/help", {
        search: "?q=grok-privacy&item=start-what",
      }),
    ).toBe("https://www.example.com/help?q=grok-privacy&item=start-what");
  });

  it("hands off theme preference on cutover redirects", () => {
    expect(
      buildMarketingCutoverRedirectUrl("https://www.example.com", "/welcome", {
        theme: "light",
      }),
    ).toBe("https://www.example.com/?theme=light");
    expect(
      buildMarketingCutoverRedirectUrl("https://www.example.com", "/help", {
        search: "?q=ai",
        theme: "dark",
      }),
    ).toBe("https://www.example.com/help?q=ai&theme=dark");
  });

  it("refuses cutover when marketing origin equals product origin (loop guard)", () => {
    expect(
      buildMarketingCutoverRedirectUrl("https://app.example.com", "/welcome", {
        productOrigin: "https://app.example.com",
      }),
    ).toBeNull();
    expect(
      buildMarketingCutoverRedirectUrl("https://app.example.com/", "/help", {
        productOrigin: "https://app.example.com",
      }),
    ).toBeNull();
    expect(
      buildMarketingCutoverRedirectUrl("https://www.example.com", "/welcome", {
        productOrigin: "https://app.example.com",
      }),
    ).toBe("https://www.example.com/");
  });

  it("detects same-site origins", () => {
    expect(
      isSameSiteOrigin("https://app.example.com", "https://app.example.com/"),
    ).toBe(true);
    expect(
      isSameSiteOrigin("https://www.example.com", "https://app.example.com"),
    ).toBe(false);
  });

  it("builds search suffix from params records", () => {
    expect(buildSearchSuffixFromParams({ q: "grok", item: "start-what" })).toBe(
      "?q=grok&item=start-what",
    );
    expect(buildSearchSuffixFromParams({})).toBe("");
  });

  it("permanent cutover is opt-in", () => {
    expect(shouldUsePermanentMarketingCutover(undefined)).toBe(false);
    expect(shouldUsePermanentMarketingCutover("true")).toBe(true);
  });

  it("maps marketing pages back to product legacy paths", () => {
    expect(productLegacyPathForMarketingPage("home")).toBe("/welcome");
    expect(productLegacyPathForMarketingPage("privacy")).toBeNull();
  });
});

describe("marketing-urls-shared", () => {
  it("builds marketing absolute and relative URLs", () => {
    expect(marketingHomeUrl("https://www.example.com")).toBe(
      "https://www.example.com/",
    );
    expect(marketingPlansUrl("https://www.example.com")).toBe(
      "https://www.example.com/plans",
    );
    expect(marketingHomeUrl("")).toBe("/");
  });
});
