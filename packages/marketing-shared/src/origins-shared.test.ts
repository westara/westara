import { describe, expect, it } from "vitest";

import {
  joinOriginPath,
  normalizeOrigin,
  resolveMarketingSiteOrigin,
  resolveProductAppOrigin,
} from "./origins-shared";
import {
  DEFAULT_MARKETING_SITE_ORIGIN,
  DEFAULT_PRODUCT_APP_ORIGIN,
  MARKETING_PATHS,
  PRODUCT_PATHS,
} from "./paths-shared";

describe("normalizeOrigin", () => {
  it("strips trailing slash and accepts host without scheme", () => {
    expect(normalizeOrigin("https://app.westara.io/")).toBe(
      "https://app.westara.io",
    );
    expect(normalizeOrigin("app.westara.io")).toBe("https://app.westara.io");
    expect(normalizeOrigin("")).toBe("");
    expect(normalizeOrigin("ftp://x")).toBe("");
  });
});

describe("resolve origins", () => {
  it("falls back to local defaults", () => {
    expect(resolveProductAppOrigin(null)).toBe(DEFAULT_PRODUCT_APP_ORIGIN);
    expect(resolveMarketingSiteOrigin(undefined)).toBe(
      DEFAULT_MARKETING_SITE_ORIGIN,
    );
    expect(resolveProductAppOrigin("https://app.example.com")).toBe(
      "https://app.example.com",
    );
  });
});

describe("joinOriginPath", () => {
  it("joins origin + path + query", () => {
    expect(
      joinOriginPath("https://app.westara.io", PRODUCT_PATHS.login, {
        source: "marketing",
      }),
    ).toBe("https://app.westara.io/login?source=marketing");
  });

  it("returns relative paths when origin is empty", () => {
    expect(joinOriginPath("", MARKETING_PATHS.plans)).toBe("/plans");
  });
});
