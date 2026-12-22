import { describe, expect, it } from "vitest";

import { productLocaleAfterAuth } from "@/lib/i18n/promote-funnel-locale-shared";

describe("productLocaleAfterAuth", () => {
  it("maps funnel-only locales to English product UI", () => {
    expect(productLocaleAfterAuth("es")).toBeNull();
    expect(productLocaleAfterAuth("fr")).toBeNull();
    expect(productLocaleAfterAuth("it")).toBeNull();
    expect(productLocaleAfterAuth("pt")).toBeNull();
    expect(productLocaleAfterAuth("nl")).toBeNull();
    expect(productLocaleAfterAuth("da")).toBeNull();
    expect(productLocaleAfterAuth("pl")).toBeNull();
    expect(productLocaleAfterAuth("ru")).toBeNull();
  });

  it("leaves full product locales unchanged (null = no write)", () => {
    expect(productLocaleAfterAuth("en")).toBeNull();
    expect(productLocaleAfterAuth("de")).toBeNull();
    expect(productLocaleAfterAuth("el")).toBeNull();
  });

  it("ignores missing locale", () => {
    expect(productLocaleAfterAuth(null)).toBeNull();
    expect(productLocaleAfterAuth(undefined)).toBeNull();
  });
});
