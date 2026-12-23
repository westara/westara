import { WESTARA_EMAIL_LAYOUT } from "@captain/brand-shared";
import {
  buildLegalEmailFooterHtml,
  DEFAULT_MARKETING_LEGAL_OPERATOR,
  legalEmailFooterLabels,
  marketingLegalHrefs,
} from "@captain/marketing-shared";
import { describe, expect, it } from "vitest";

import {
  buildLayoutHtmlFromPlainText,
  plainTextToEmailBodyHtml,
  WESTARA_EMAIL_COMPANY_LINE,
} from "./email-layout-shared";

describe("plainTextToEmailBodyHtml", () => {
  it("splits paragraphs, escapes and linkifies", () => {
    const html = plainTextToEmailBodyHtml(
      "Hallo <Max>,\n\nZeile 1\nZeile 2\n\nhttps://app.westara.io/x?a=1&b=2",
    );
    expect(html.match(/<p /g)?.length).toBe(3);
    expect(html).toContain("Hallo &lt;Max&gt;,");
    expect(html).toContain("Zeile 1<br />Zeile 2");
    expect(html).toContain('href="https://app.westara.io/x?a=1&amp;b=2"');
    expect(html).toContain(`color:${WESTARA_EMAIL_LAYOUT.link}`);
  });
});

describe("buildLayoutHtmlFromPlainText", () => {
  it("wraps text mail in the shared layout with footer and preheader", () => {
    const html = buildLayoutHtmlFromPlainText({
      assetOrigin: "https://app.westara.io",
      text: "Deine Kündigung ist eingegangen.",
      preheader: "Kündigung eingegangen",
      lang: "de",
    });
    expect(html).toMatchSnapshot();
    const withFooter = buildLayoutHtmlFromPlainText({
      assetOrigin: "https://app.westara.io",
      text: "x",
      legalFooterHtml: buildLegalEmailFooterHtml(
        DEFAULT_MARKETING_LEGAL_OPERATOR,
        marketingLegalHrefs("https://westara.io"),
        legalEmailFooterLabels("de"),
        WESTARA_EMAIL_LAYOUT.muted,
      ),
    });
    expect(withFooter).toContain(WESTARA_EMAIL_COMPANY_LINE);
    expect(html).toContain("max-width:560px");
    expect(html).toContain("prefers-color-scheme: dark");
    expect(html).toContain("Kündigung eingegangen");
  });
});
