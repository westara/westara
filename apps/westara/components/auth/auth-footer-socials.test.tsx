/**
 * The app footer's social icon links (card 364366260): X, LinkedIn and
 * Instagram, same as the westara.io footer. Static markup only (no jsdom).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { deployment, locale } = vi.hoisted(() => ({
  deployment: { runtime: null as { mode: string } | null },
  locale: { value: "en" },
}));

vi.mock("@/providers/deployment-provider", () => ({
  useOptionalDeploymentRuntime: () => deployment.runtime,
  useDeploymentContext: () => ({ runtime: deployment.runtime }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
}));

vi.mock("next/image", () => ({ default: () => null }));

vi.mock("next-intl", () => ({
  useLocale: () => locale.value,
  useTranslations: () => {
    const t = (key: string) => key;
    t.has = () => false;
    t.rich = (key: string) => key;
    return t;
  },
}));

vi.mock("@/hooks/use-auth-copy", () => ({
  useAuthCopy: () => ({
    pricing: { hrefForPage: () => "/plans" },
    site: {
      brandName: "Westara",
      footerCopyright: "© {year} Westara",
      footerHelp: "Help",
      footerSecurity: "Security",
    },
  }),
}));

vi.mock("@/hooks/use-captain-theme", () => ({
  useCaptainTheme: () => ({ preference: "system" }),
}));

import { AuthMarketingSiteFooter } from "@/components/auth/auth-marketing-site-footer";

const render = () =>
  renderToStaticMarkup(
    createElement(AuthMarketingSiteFooter, { activePage: "contract" }),
  );

beforeEach(() => {
  deployment.runtime = null;
  locale.value = "en";
});

describe("app footer social links", () => {
  it("show X, LinkedIn and Instagram in that order, under the brand line", () => {
    const html = render();
    const hrefs = [
      ...html.matchAll(
        /<a href="(https:\/\/(?:x|www\.linkedin|www\.instagram)\.com[^"]*)"/g,
      ),
    ].map((m) => m[1]);
    expect(hrefs).toEqual([
      "https://x.com/westara_io",
      "https://www.linkedin.com/company/westara",
      "https://www.instagram.com/westara_io/",
    ]);
    expect(html.indexOf("marketing-site-footer-tagline")).toBeLessThan(
      html.indexOf("marketing-site-footer-socials"),
    );
  });

  it("give Instagram the X link's target and the me noopener rel", () => {
    const html = render();
    expect(html).toContain(
      '<a href="https://x.com/westara_io" aria-label="Westara on X" target="_blank" rel="noopener noreferrer"',
    );
    expect(html).toContain(
      '<a href="https://www.instagram.com/westara_io/" aria-label="Westara on Instagram" target="_blank" rel="me noopener"',
    );
    expect(
      html.match(/<svg viewBox="0 0 24 24" aria-hidden="true">/g),
    ).toHaveLength(3);
  });

  it.each([
    ["de", "Westara auf Instagram"],
    ["en", "Westara on Instagram"],
    ["es", "Westara en Instagram"],
    ["fr", "Westara sur Instagram"],
    ["it", "Westara su Instagram"],
    ["pt", "Westara no Instagram"],
    ["nl", "Westara op Instagram"],
    ["da", "Westara på Instagram"],
    ["pl", "Westara na Instagram"],
    ["el", "Η Westara στο Instagram"],
    ["ru", "Westara в Instagram"],
  ])("label Instagram in %s like the marketing footer", (loc, label) => {
    locale.value = loc;
    const html = render();
    expect(html).toContain(`aria-label="${label}"`);
    expect(html).toContain(`aria-label="${label.replace("Instagram", "X")}"`);
  });

  it("stay off a self-hosted install", () => {
    deployment.runtime = { mode: "sovereign" };
    const html = render();
    expect(html).not.toContain("instagram.com");
    expect(html).not.toContain("marketing-site-footer-socials");
  });

  it("use the same label wording as the marketing footer in all 11 locales", () => {
    const dir = join(
      __dirname,
      "..",
      "..",
      "..",
      "..",
      "packages",
      "marketing-shared",
      "content",
      "phase2",
    );
    const source = readFileSync(
      join(__dirname, "auth-footer-socials.tsx"),
      "utf8",
    );
    for (const loc of [
      "en",
      "de",
      "es",
      "fr",
      "it",
      "pt",
      "nl",
      "da",
      "pl",
      "el",
      "ru",
    ]) {
      const copy = JSON.parse(readFileSync(join(dir, `${loc}.json`), "utf8"));
      const label: string = copy.start.socialLabel;
      expect(source, loc).toContain(`${loc}: "${label}"`);
    }
  });
});
