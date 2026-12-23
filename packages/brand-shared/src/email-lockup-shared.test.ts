import { describe, expect, it } from "vitest";

import { WESTARA_PWA_ICON_VERSION } from "./assets-shared";
import {
  assertEmailAssetOrigin,
  buildWestaraBrandedEmailHtml,
  buildWestaraEmailBrandHeaderHtml,
  buildWestaraEmailCtaButtonHtml,
  buildWestaraEmailDarkModeCss,
  buildWestaraEmailDocumentHtml,
  buildWestaraEmailHeadlineHtml,
  buildWestaraEmailQuoteHtml,
  escapeEmailAttr,
  escapeEmailHtml,
  WESTARA_EMAIL_DARK,
  WESTARA_EMAIL_LAYOUT,
} from "./email-lockup-shared";

describe("email HTML escaping", () => {
  it("escapes body text", () => {
    expect(escapeEmailHtml(`a<b>&'"c`)).toBe("a&lt;b&gt;&amp;&#39;&quot;c");
  });

  it("escapes attribute values including ampersands", () => {
    expect(escapeEmailAttr(`https://x.test/?a=1&b=2"`)).toBe(
      "https://x.test/?a=1&amp;b=2&quot;",
    );
  });
});

describe("assertEmailAssetOrigin", () => {
  it("normalizes https origins", () => {
    expect(assertEmailAssetOrigin("https://app.westara.io/")).toBe(
      "https://app.westara.io",
    );
  });

  it("rejects empty and non-http schemes", () => {
    expect(() => assertEmailAssetOrigin("")).toThrow(/required/i);
    expect(() => assertEmailAssetOrigin("ftp://x.test")).toThrow(/http/i);
  });
});

describe("email brand lockup", () => {
  it("embeds mark64 with shared cache bust and escaped attrs", () => {
    const html = buildWestaraEmailBrandHeaderHtml("https://app.westara.io");
    expect(html).toContain("westara-mark-128.png");
    expect(html).toContain(`v=${WESTARA_PWA_ICON_VERSION}`);
    expect(html).toContain("Westara");
    expect(html).toContain(`color:${WESTARA_EMAIL_LAYOUT.headline}`);
    expect(html).toMatch(/src="https:\/\/app\.westara\.io\/brand\//);
    expect(html).toContain('align="center"');
    expect(html).toContain(`width="${WESTARA_EMAIL_LAYOUT.lockupMarkPx}"`);
    expect(WESTARA_EMAIL_LAYOUT.lockupMarkPx).toBe(36);
    expect(html).toContain(
      `font-size:${WESTARA_EMAIL_LAYOUT.lockupWordmarkPx}px`,
    );
    expect(html).toContain("padding:0 0 0 12px");
    expect(html).not.toContain("padding:0 0 8px");
    expect(html.match(/<tr>/g)?.length).toBe(1);
  });

  it("builds the palette's CTA (gold only via dark CSS) and escapes multi-param hrefs", () => {
    const html = buildWestaraEmailCtaButtonHtml(
      "https://app.westara.io/login?a=1&b=2",
      'Go "now"',
    );
    expect(html).toContain(`bgcolor="${WESTARA_EMAIL_LAYOUT.cta}"`);
    expect(html).toContain(`color:${WESTARA_EMAIL_LAYOUT.ctaText}`);
    expect(html).not.toContain(WESTARA_EMAIL_DARK.cta);
    expect(html).toContain('class="wst-cta"');
    expect(html).toContain("&quot;");
    expect(html).toContain("a=1&amp;b=2");
    expect(html).toContain("padding:14px 28px");
    expect(html).toContain('target="_blank"');
    expect(html).toContain('width="100%"');
    expect(html).toContain('<td align="left">');
  });

  it("wraps body in the shared 560 px document with preheader, dark mode and company line", () => {
    const html = buildWestaraBrandedEmailHtml({
      assetOrigin: "https://app.westara.io",
      introHtml: "Hello",
      ctaHtml: "<a>Go</a>",
      expiresHtml: "Soon",
      headline: "You're invited",
      preheader: "Join the household",
      lang: "en",
    });
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain('<html lang="en"');
    expect(html).toContain('<meta name="color-scheme" content="light dark" />');
    expect(html).toContain("@media (prefers-color-scheme: dark)");
    expect(html).toContain("[data-ogsc] .wst-page");
    expect(html).toContain(WESTARA_EMAIL_DARK.page);
    expect(html).toContain("Hello");
    expect(html).toContain("westara-mark-128");
    expect(WESTARA_EMAIL_LAYOUT.cardMaxWidthPx).toBe(560);
    expect(html).toContain("max-width:560px");
    expect(html).toContain("text-align:left");
    expect(html).toContain("You&#39;re invited");
    expect(html).toContain("Join the household");
    expect(html).toContain("mso-hide:all");
    expect(html.indexOf("mso-hide:all")).toBeLessThan(html.indexOf("Hello"));
    expect(html).not.toContain("height:3px");
  });

  it("renders the legal footer under a hairline, nothing when absent", () => {
    const withFooter = buildWestaraEmailDocumentHtml({
      assetOrigin: "https://app.westara.io",
      bodyHtml: "<p>x</p>",
      legalFooterHtml: "<p>Operator line</p>",
    });
    expect(withFooter).toContain('class="wst-foot"');
    expect(withFooter.indexOf("<p>x</p>")).toBeLessThan(
      withFooter.indexOf("Operator line"),
    );
    const bare = buildWestaraEmailDocumentHtml({
      assetOrigin: "https://app.westara.io",
      bodyHtml: "<p>x</p>",
    });
    expect(bare).not.toContain('class="wst-foot"');
  });

  it("dark CSS swaps the CTA, panels and row lines to the dark palette", () => {
    const css = buildWestaraEmailDarkModeCss();
    expect(css).toContain(
      `.wst-cta{background:${WESTARA_EMAIL_DARK.cta} !important;border-color:${WESTARA_EMAIL_DARK.cta} !important;}`,
    );
    expect(css).toContain(`color:${WESTARA_EMAIL_DARK.ctaText} !important;`);
    expect(css).toContain(
      `.wst-panel{background:${WESTARA_EMAIL_DARK.panel} !important;`,
    );
    expect(css).toContain(
      `.wst-row{border-color:${WESTARA_EMAIL_DARK.hairline} !important;}`,
    );
    expect(css).toContain("color-scheme:light dark");
  });

  it("quotes a message in a panel and escapes it", () => {
    const html = buildWestaraEmailQuoteHtml("Your <note>", "a <script>");
    expect(html).toContain("Your &lt;note&gt;");
    expect(html).toContain("a &lt;script&gt;");
    expect(html).toContain('class="wst-panel"');
  });

  it("escapes headlines and supports left-aligned documents", () => {
    expect(buildWestaraEmailHeadlineHtml(`A <b>title`)).toContain(
      "A &lt;b&gt;title",
    );
    const html = buildWestaraEmailDocumentHtml({
      assetOrigin: "https://app.westara.io",
      bodyHtml: "<p>List</p>",
      align: "left",
      legalFooterHtml: "<p>Legal</p>",
    });
    expect(html).toContain("text-align:left");
    expect(html).toContain('align="left"');
    expect(html.indexOf("<p>List</p>")).toBeLessThan(html.indexOf("Legal"));
    expect(html).toContain(
      `border-top:1px solid ${WESTARA_EMAIL_LAYOUT.hairline}`,
    );
  });
});
