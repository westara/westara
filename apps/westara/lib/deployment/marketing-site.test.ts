import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
  }),
  headers: async () => ({
    get: () => null,
  }),
}));

describe("marketing-site cutover env", () => {
  const keys = [
    "MARKETING_SITE_URL",
    "NEXT_PUBLIC_MARKETING_SITE_URL",
    "MARKETING_CUTOVER_PERMANENT",
    "NEXTAUTH_URL",
    "AUTH_URL",
  ] as const;
  const originals: Record<string, string | undefined> = {};

  for (const key of keys) {
    originals[key] = process.env[key];
  }

  afterEach(() => {
    for (const key of keys) {
      const value = originals[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    vi.resetModules();
  });

  it("returns null when MARKETING_SITE_URL unset (public var alone does not arm)", async () => {
    delete process.env.MARKETING_SITE_URL;
    process.env.NEXT_PUBLIC_MARKETING_SITE_URL = "https://www.example.com";
    const { getConfiguredMarketingSiteOrigin, getMarketingCutoverRedirectUrl } =
      await import("./marketing-site");
    expect(getConfiguredMarketingSiteOrigin()).toBeNull();
    expect(await getMarketingCutoverRedirectUrl("/welcome")).toBeNull();
  });

  it("builds cutover URL when MARKETING_SITE_URL is set to a distinct host", async () => {
    process.env.MARKETING_SITE_URL = "https://www.westara.example";
    process.env.NEXTAUTH_URL = "https://app.westara.example";
    delete process.env.NEXT_PUBLIC_MARKETING_SITE_URL;
    const { getConfiguredMarketingSiteOrigin, getMarketingCutoverRedirectUrl } =
      await import("./marketing-site");
    expect(getConfiguredMarketingSiteOrigin()).toBe(
      "https://www.westara.example",
    );
    expect(await getMarketingCutoverRedirectUrl("/welcome")).toBe(
      "https://www.westara.example/",
    );
    expect(
      await getMarketingCutoverRedirectUrl("/help", {
        search: "?q=grok-privacy",
      }),
    ).toBe("https://www.westara.example/help?q=grok-privacy");
  });

  it("hands off explicit theme option on cutover URLs", async () => {
    process.env.MARKETING_SITE_URL = "https://www.westara.example";
    process.env.NEXTAUTH_URL = "https://app.westara.example";
    const { getMarketingCutoverRedirectUrl } = await import("./marketing-site");
    expect(
      await getMarketingCutoverRedirectUrl("/welcome", { theme: "light" }),
    ).toBe("https://www.westara.example/?theme=light");
  });

  it("skips cutover when the request is an installed PWA", async () => {
    process.env.MARKETING_SITE_URL = "https://www.westara.example";
    process.env.NEXTAUTH_URL = "https://app.westara.example";
    const { getMarketingCutoverRedirectUrl } = await import("./marketing-site");
    expect(
      await getMarketingCutoverRedirectUrl("/welcome", {
        search: "?source=pwa",
      }),
    ).toBeNull();
  });

  it("refuses cutover when marketing origin equals product origin", async () => {
    process.env.MARKETING_SITE_URL = "https://app.example.com";
    process.env.NEXTAUTH_URL = "https://app.example.com";
    const { getConfiguredMarketingSiteOrigin, getMarketingCutoverRedirectUrl } =
      await import("./marketing-site");
    expect(getConfiguredMarketingSiteOrigin()).toBeNull();
    expect(await getMarketingCutoverRedirectUrl("/welcome")).toBeNull();
    expect(await getMarketingCutoverRedirectUrl("/help")).toBeNull();
  });
});
