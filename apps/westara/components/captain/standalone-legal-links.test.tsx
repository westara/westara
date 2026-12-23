/**
 * Card zhNvU2s: ≤2-click path to Impressum + Datenschutz on pages outside the
 * captain shell (404, global-error, /einwand, /widerrufen, /ops).
 * Static markup only (no jsdom), so it also proves the block renders without
 * app providers (global-error edge case).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StandaloneLegalLinks } from "@/components/captain/standalone-legal-links";
import {
  LEGAL_FOOTER_LABELS,
  parseOssSourceLinkEnabled,
} from "@/lib/captain/legal/legal-footer-labels-shared";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

const APP_ROOT = join(__dirname, "..", "..");

function source(relativePath: string): string {
  return readFileSync(join(APP_ROOT, relativePath), "utf8");
}

function anchors(html: string): { href: string; text: string }[] {
  return [
    ...html.matchAll(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g),
  ].map((match) => ({
    href: match[1] ?? "",
    text: (match[2] ?? "").replace(
      /<span class="sr-only">[\s\S]*?<\/span>/,
      "",
    ),
  }));
}

describe("StandaloneLegalLinks", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders visible Privacy + Legal notice text links without providers (global-error) and hides OSS link by default", () => {
    vi.stubEnv("NEXT_PUBLIC_OSS_SOURCE_LINK", "");
    const html = renderToStaticMarkup(<StandaloneLegalLinks />);
    const links = anchors(html);

    expect(links).toHaveLength(2);
    expect(links[0]?.href).toMatch(/^https?:\/\/[^/]+\/de\/privacy$/);
    expect(links[1]?.href).toMatch(/^https?:\/\/[^/]+\/de\/imprint$/);
    expect(links[0]?.text).toBe("Datenschutz · Privacy");
    expect(links[1]?.text).toBe("Impressum · Legal notice");
    expect(html).not.toContain("github.com/westara/westara");
    expect(html).toContain('target="_blank"');
    expect(html).not.toMatch(/<svg|<img/);
  });

  it("renders the AGPL-3.0 source link when NEXT_PUBLIC_OSS_SOURCE_LINK is enabled", () => {
    vi.stubEnv("NEXT_PUBLIC_OSS_SOURCE_LINK", "true");
    const html = renderToStaticMarkup(<StandaloneLegalLinks />);
    const links = anchors(html);

    expect(links).toHaveLength(3);
    expect(links[2]?.href).toBe("https://github.com/westara/westara");
    expect(links[2]?.text).toBe(
      "Quellcode (AGPL-3.0) · Source code (AGPL-3.0)",
    );
  });

  it.each(CAPTAIN_LOCALES)(
    "uses the shell footer labels for %s (flag off and flag on)",
    (locale) => {
      const messages = JSON.parse(
        source(join("messages", locale + ".json")),
      ) as {
        nav: { legalFooter: Record<string, string> };
      };
      expect(LEGAL_FOOTER_LABELS[locale]).toEqual({
        navAria: messages.nav.legalFooter.navAria,
        privacy: messages.nav.legalFooter.privacy,
        imprint: messages.nav.legalFooter.imprint,
        sourceCode: messages.nav.legalFooter.sourceCode,
        opensInNewTab: messages.nav.legalFooter.opensInNewTab,
      });

      vi.stubEnv("NEXT_PUBLIC_OSS_SOURCE_LINK", "");
      const linksOff = anchors(
        renderToStaticMarkup(<StandaloneLegalLinks locale={locale} />),
      );
      expect(linksOff.map((link) => link.text)).toEqual([
        LEGAL_FOOTER_LABELS[locale].privacy,
        LEGAL_FOOTER_LABELS[locale].imprint,
      ]);

      vi.stubEnv("NEXT_PUBLIC_OSS_SOURCE_LINK", "true");
      const linksOn = anchors(
        renderToStaticMarkup(<StandaloneLegalLinks locale={locale} />),
      );
      expect(linksOn.map((link) => link.text)).toEqual([
        LEGAL_FOOTER_LABELS[locale].privacy,
        LEGAL_FOOTER_LABELS[locale].imprint,
        LEGAL_FOOTER_LABELS[locale].sourceCode,
      ]);
      const prefix = locale === "en" ? "" : "/" + locale;
      expect(linksOn[0]?.href).toMatch(
        new RegExp("^https?://[^/]+" + prefix + "/privacy$"),
      );
      expect(linksOn[1]?.href).toMatch(
        new RegExp("^https?://[^/]+" + prefix + "/imprint$"),
      );
      expect(linksOn[2]?.href).toBe("https://github.com/westara/westara");
    },
  );

  it("parses NEXT_PUBLIC_OSS_SOURCE_LINK with default OFF and gates all 5 app surfaces", () => {
    expect(parseOssSourceLinkEnabled(undefined)).toBe(false);
    expect(parseOssSourceLinkEnabled(null)).toBe(false);
    expect(parseOssSourceLinkEnabled("")).toBe(false);
    expect(parseOssSourceLinkEnabled("false")).toBe(false);
    expect(parseOssSourceLinkEnabled("0")).toBe(false);
    expect(parseOssSourceLinkEnabled("no")).toBe(false);
    expect(parseOssSourceLinkEnabled("true")).toBe(true);
    expect(parseOssSourceLinkEnabled("1")).toBe(true);
    expect(parseOssSourceLinkEnabled("YES")).toBe(true);

    for (const rel of [
      "components/auth/auth-stage.tsx",
      "components/auth/auth-marketing-site-footer.tsx",
      "components/captain/captain-legal-nav.tsx",
      "components/captain/standalone-legal-links.tsx",
      "components/captain/about/westara-about-surface.tsx",
    ]) {
      const code = source(rel);
      expect(code, rel).toContain("isOssSourceLinkEnabled()");
      expect(code, rel).toContain("WESTARA_SOURCE_CODE_URL");
    }
  });

  it("anchors the English matcher so it rejects locale-prefixed hrefs", () => {
    const prefix = "";
    const privacy = new RegExp(`^https?://[^/]+${prefix}/privacy$`);
    const imprint = new RegExp(`^https?://[^/]+${prefix}/imprint$`);

    expect("https://westara.io/privacy").toMatch(privacy);
    expect("https://westara.io/de/privacy").not.toMatch(privacy);
    expect("https://westara.io/imprint").toMatch(imprint);
    expect("https://westara.io/de/imprint").not.toMatch(imprint);
  });
});

describe("outside-shell pages carry the legal links (zhNvU2s)", () => {
  it.each([
    ["404", "app/not-found.tsx"],
    ["global-error", "app/global-error.tsx"],
    ["/ops", "app/(ops)/ops/layout.tsx"],
  ])("%s renders StandaloneLegalLinks", (_name, path) => {
    expect(source(path)).toContain("<StandaloneLegalLinks");
  });

  it.each([
    ["/einwand", "app/(auth)/einwand/page.tsx", "ContractObjectionFlow"],
    ["/widerrufen", "app/(auth)/widerrufen/page.tsx", "ContractRequestFlow"],
  ])("%s uses the contract shell with the site footer", (_name, path, flow) => {
    expect(source(path)).toContain(`<${flow}`);
    const flowSource = source(
      flow === "ContractObjectionFlow"
        ? "components/legal/contract-objection-flow.tsx"
        : "components/legal/contract-request-flow.tsx",
    );
    expect(flowSource).toMatch(
      /<AuthMarketingPageShell\s+activePage="contract"/,
    );
  });

  it("the contract shell renders the site footer with Privacy + Imprint", () => {
    const chrome = source("components/auth/auth-site-chrome.tsx");
    // Every page in this shell gets the footer, whichever page it is.
    expect(chrome).toMatch(
      /<\/main>\s*<AuthSiteFooter activePage=\{activePage\}/,
    );

    const footer = source("components/auth/auth-marketing-site-footer.tsx");
    expect(footer).toContain("href={privacy}");
    expect(footer).toContain("href={imprint}");
    expect(footer).toContain("{auth.site.footerPrivacy}");
    expect(footer).toContain("{auth.site.footerImprint}");
  });
});
