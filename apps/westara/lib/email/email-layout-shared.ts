/**
 * Shared email layout entry points for the app.
 * Every transactional mail renders through `buildWestaraEmailDocumentHtml`
 * (packages/brand-shared). This adds the plain-text → layout bridge for
 * mails whose copy is text-only (e.g. Kündigung confirmations), so they get
 * the same 560 px column, preheader, dark mode and company footer.
 */

import {
  buildWestaraEmailDocumentHtml,
  buildWestaraEmailParagraphHtml,
  escapeEmailHtml,
  WESTARA_EMAIL_LAYOUT,
} from "@captain/brand-shared";
import { WESTARA_EMAIL_COMPANY_LINE } from "@captain/marketing-shared";

export { WESTARA_EMAIL_COMPANY_LINE };

const URL_RE = /(https?:\/\/[^\s<]+)/g;

function linkify(escaped: string): string {
  return escaped.replace(
    URL_RE,
    (url) =>
      `<a href="${url}" target="_blank" style="color:${WESTARA_EMAIL_LAYOUT.link};text-decoration:underline;">${url}</a>`,
  );
}

/** Plain text (blank-line paragraphs) → escaped, linkified body HTML. */
export function plainTextToEmailBodyHtml(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) =>
      buildWestaraEmailParagraphHtml(
        linkify(escapeEmailHtml(block)).replace(/\n/g, "<br />"),
        "body",
      ),
    )
    .join("");
}

/** Wrap a text-only mail in the shared layout. The text part stays as-is. */
export function buildLayoutHtmlFromPlainText(input: {
  assetOrigin: string;
  text: string;
  preheader?: string;
  legalFooterHtml?: string;
  lang?: string;
}): string {
  return buildWestaraEmailDocumentHtml({
    assetOrigin: input.assetOrigin,
    bodyHtml: plainTextToEmailBodyHtml(input.text),
    legalFooterHtml: input.legalFooterHtml,
    preheader: input.preheader,
    lang: input.lang,
    align: "left",
  });
}
