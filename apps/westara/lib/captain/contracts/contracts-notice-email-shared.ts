/**
 * Notice-by reminder mail — same lockup as Radar alerts.
 * Names only; never Vertragsnummer.
 */

import {
  buildWestaraEmailCtaButtonHtml,
  buildWestaraEmailDocumentHtml,
  buildWestaraEmailHeadlineHtml,
  escapeEmailHtml,
  WESTARA_EMAIL_LAYOUT,
  WESTARA_EMAIL_STYLE,
} from "@captain/brand-shared";

import { contractNoticeEmailCopy } from "@/lib/captain/contracts/contracts-notice-email-copy-shared";
import { fillEmailCopy } from "@/lib/email/email-copy-fill-shared";
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

export function buildContractNoticeEmailCopy(input: {
  names: readonly string[];
  contractsUrl: string;
  assetOrigin: string;
  legalFooterHtml?: string;
  locale?: AppRequestLocale;
}): { subject: string; text: string; html: string } {
  const copy = contractNoticeEmailCopy(input.locale ?? "en");
  const count = input.names.length;
  const subject =
    count === 1 ? copy.subjectOne : fillEmailCopy(copy.subjectMany, { count });
  const headline = count === 1 ? copy.headlineOne : copy.headlineMany;
  const lines = input.names.slice(0, 12);
  const cta = buildWestaraEmailCtaButtonHtml(input.contractsUrl, copy.cta);
  const rows = lines
    .map((name, index) => {
      const border =
        index === lines.length - 1
          ? "none"
          : `1px solid ${WESTARA_EMAIL_LAYOUT.hairline}`;
      return `<tr><td class="wst-row" style="padding:12px 0;border-bottom:${border};">${escapeEmailHtml(name)}</td></tr>`;
    })
    .join("");

  return {
    subject,
    text: [
      headline,
      "",
      ...lines.map((name) => `• ${name}`),
      "",
      `${copy.cta}: ${input.contractsUrl}`,
      "",
      copy.whisper,
    ].join("\n"),
    html: buildWestaraEmailDocumentHtml({
      assetOrigin: input.assetOrigin,
      align: "left",
      preheader: subject,
      legalFooterHtml: input.legalFooterHtml,
      bodyHtml: `${buildWestaraEmailHeadlineHtml(headline)}<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${rows}</table>${cta}<p style="${WESTARA_EMAIL_STYLE.whisper}">${escapeEmailHtml(copy.whisper)}</p>`,
    }),
  };
}
