/**
 * Confirmation the captain receives after Hilfe & Kontakt.
 * The promise is two working days, the same clock as the ticket SLA.
 */

import {
  buildWestaraEmailDocumentHtml,
  buildWestaraEmailHeadlineHtml,
  buildWestaraEmailParagraphHtml,
  escapeEmailHtml,
  WESTARA_BRAND,
  WESTARA_EMAIL_LAYOUT,
  WESTARA_EMAIL_STYLE,
} from "@captain/brand-shared";

export type HelpContactConfirmationMail = {
  subject: string;
  html: string;
  text: string;
};

function copy(locale: string): {
  subject: string;
  headline: string;
  body: string;
  quotedLabel: string;
} {
  if (locale.toLowerCase().startsWith("de")) {
    return {
      subject: "Wir haben deine Nachricht erhalten",
      headline: "Danke, dass du geschrieben hast",
      body: "Wir lesen deine Nachricht und antworten an diese Adresse. Die erste Antwort kommt innerhalb von zwei Werktagen.",
      quotedLabel: "Deine Nachricht",
    };
  }
  return {
    subject: "We received your message",
    headline: "Thank you for writing",
    body: "We read your message and reply to this address. The first reply is within two working days.",
    quotedLabel: "Your message",
  };
}

function preview(body: string): string {
  const line = body.replace(/\s+/g, " ").trim();
  if (line.length <= 400) return line;
  return `${line.slice(0, 399).trimEnd()}…`;
}

export function buildHelpContactConfirmationEmail(input: {
  assetOrigin: string;
  locale: string;
  ref: string;
  message: string;
  legalFooterHtml?: string;
}): HelpContactConfirmationMail {
  const text = copy(input.locale);
  const quoted = preview(input.message);
  const subject = `${text.subject} (${input.ref})`;
  const quote = `<p style="${WESTARA_EMAIL_STYLE.section}">${escapeEmailHtml(text.quotedLabel)}</p><blockquote style="margin:0;padding:14px 16px;border-left:3px solid ${WESTARA_BRAND.goldCta};background:${WESTARA_EMAIL_LAYOUT.canvas};color:${WESTARA_EMAIL_LAYOUT.ink};font-family:${WESTARA_EMAIL_LAYOUT.fontFamily};font-size:14px;line-height:1.55;text-align:left;">${escapeEmailHtml(quoted)}</blockquote>`;
  const html = buildWestaraEmailDocumentHtml({
    assetOrigin: input.assetOrigin,
    align: "center",
    preheader: text.body,
    legalFooterHtml: input.legalFooterHtml,
    bodyHtml: `${buildWestaraEmailHeadlineHtml(text.headline)}${buildWestaraEmailParagraphHtml(escapeEmailHtml(text.body))}${buildWestaraEmailParagraphHtml(escapeEmailHtml(input.ref))}${quote}`,
  });
  return {
    subject,
    html,
    text: [
      text.headline,
      "",
      text.body,
      "",
      input.ref,
      "",
      text.quotedLabel,
      quoted,
    ].join("\n"),
  };
}
