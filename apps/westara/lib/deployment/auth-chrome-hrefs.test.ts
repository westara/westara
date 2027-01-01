import { afterEach, describe, expect, it, vi } from "vitest";

const cookieValues = new Map<string, string>();
const headerValues = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = cookieValues.get(name);
      return value === undefined ? undefined : { value };
    },
  }),
  headers: async () => ({
    get: (name: string) => headerValues.get(name.toLowerCase()) ?? null,
  }),
}));

describe("getAuthChromeHrefs", () => {
  const keys = [
    "MARKETING_SITE_URL",
    "NEXT_PUBLIC_MARKETING_SITE_URL",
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
    vi.unstubAllEnvs();
    cookieValues.clear();
    headerValues.clear();
    vi.resetModules();
  });

  it("points home and legal at the website when its redirects are off", async () => {
    delete process.env.MARKETING_SITE_URL;
    delete process.env.NEXT_PUBLIC_MARKETING_SITE_URL;
    process.env.NEXTAUTH_URL = "http://localhost:3003";
    const { getAuthChromeHrefs } = await import("./auth-chrome-hrefs");
    const hrefs = await getAuthChromeHrefs();
    expect(hrefs.siteHomeHref).toBe("http://localhost:3004/");
    // Dev without cutover uses local marketing :3004 or production default when NODE_ENV=production.
    expect(hrefs.privacyHref).toMatch(/\/privacy$/);
    expect(hrefs.imprintHref).toMatch(/\/imprint$/);
    expect(hrefs.termsHref).toMatch(/\/terms$/);
    expect(hrefs.privacyHref.startsWith("http")).toBe(true);
  });

  it("keeps the product alias on a self-hosted install", async () => {
    delete process.env.MARKETING_SITE_URL;
    delete process.env.NEXT_PUBLIC_MARKETING_SITE_URL;
    process.env.NEXTAUTH_URL = "http://localhost:3003";
    vi.stubEnv("DEPLOYMENT_MODE", "sovereign");
    const { getAuthChromeHrefs } = await import("./auth-chrome-hrefs");
    expect((await getAuthChromeHrefs()).siteHomeHref).toBe("/welcome");
  });

  it("keeps home on product login when the request is an installed PWA", async () => {
    process.env.MARKETING_SITE_URL = "https://www.example.com";
    process.env.NEXTAUTH_URL = "https://app.example.com";
    headerValues.set("sec-ch-display-mode", "standalone");
    const { getAuthChromeHrefs } = await import("./auth-chrome-hrefs");
    const hrefs = await getAuthChromeHrefs();
    expect(hrefs.siteHomeHref).toBe("/login?source=pwa");
    expect(hrefs.privacyHref).toBe("https://www.example.com/privacy");
  });

  it("points home + legal at marketing site when cutover armed", async () => {
    process.env.MARKETING_SITE_URL = "https://www.example.com";
    process.env.NEXTAUTH_URL = "https://app.example.com";
    const { getAuthChromeHrefs } = await import("./auth-chrome-hrefs");
    expect(await getAuthChromeHrefs()).toEqual({
      siteHomeHref: "https://www.example.com/",
      privacyHref: "https://www.example.com/privacy",
      imprintHref: "https://www.example.com/imprint",
      termsHref: "https://www.example.com/terms",
    });
  });

  it("uses www.westara.io legal URLs for production app host", async () => {
    delete process.env.MARKETING_SITE_URL;
    delete process.env.NEXT_PUBLIC_MARKETING_SITE_URL;
    process.env.NEXTAUTH_URL = "https://app.westara.io";
    const { getAuthChromeHrefs, getProductLegalHrefs } = await import(
      "./auth-chrome-hrefs"
    );
    expect((await getAuthChromeHrefs()).privacyHref).toBe(
      "https://www.westara.io/privacy",
    );
    expect(getProductLegalHrefs().termsHref).toBe(
      "https://www.westara.io/terms",
    );
  });
});
