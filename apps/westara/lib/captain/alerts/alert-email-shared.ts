/**
 * Radar alert digest — same lockup as auth / invite / billing mail.
 */

import {
  buildWestaraEmailCtaButtonHtml,
  buildWestaraEmailDocumentHtml,
  buildWestaraEmailHeadlineHtml,
  escapeEmailHtml,
  WESTARA_EMAIL_LAYOUT,
  WESTARA_EMAIL_STYLE,
} from "@captain/brand-shared";

import {
  alertEmailCopy,
  alertEmailTypeLabel,
} from "@/lib/captain/alerts/alert-email-copy-shared";
import type { AlertType } from "@/lib/captain/alerts/alerts-shared";
import { fillEmailCopy } from "@/lib/email/email-copy-fill-shared";
import {
  type AppRequestLocale,
  formatLocaleForAppRequestLocale,
} from "@/lib/i18n/app-request-locale-shared";

export type AlertEmailTrigger = {
  symbol: string | null;
  alertType: AlertType;
  threshold: number;
  observed: number;
};

function formatAlertNumber(value: number, locale: AppRequestLocale): string {
  // EN keeps the US grouping it always had; other locales follow their region.
  const tag =
    locale === "en" ? "en-US" : formatLocaleForAppRequestLocale(locale);
  return new Intl.NumberFormat(tag, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatAlertLine(
  item: AlertEmailTrigger,
  locale: AppRequestLocale,
): string {
  const sym = item.symbol ? `${item.symbol} ` : "";
  return `${sym}${fillEmailCopy(alertEmailCopy(locale).line, {
    label: alertEmailTypeLabel(locale, item.alertType),
    observed: formatAlertNumber(item.observed, locale),
    threshold: formatAlertNumber(item.threshold, locale),
  })}`;
}

function alertRowHtml(
  item: AlertEmailTrigger,
  isLast: boolean,
  locale: AppRequestLocale,
): string {
  const label = alertEmailTypeLabel(locale, item.alertType);
  const symbol = item.symbol?.trim() || "Westara";
  const border = isLast ? "none" : `1px solid ${WESTARA_EMAIL_LAYOUT.hairline}`;
  const detail = fillEmailCopy(alertEmailCopy(locale).detail, {
    observed: escapeEmailHtml(formatAlertNumber(item.observed, locale)),
    threshold: escapeEmailHtml(formatAlertNumber(item.threshold, locale)),
  });
  return `<tr>
    <td class="wst-row" style="padding:12px 0;border-bottom:${border};font-family:${WESTARA_EMAIL_LAYOUT.fontFamily};">
      <div style="font-size:14px;line-height:1.4;font-weight:600;color:${WESTARA_EMAIL_LAYOUT.headline};">${escapeEmailHtml(symbol)} ${escapeEmailHtml(label)}</div>
      <div style="padding-top:4px;font-size:13px;line-height:1.4;color:${WESTARA_EMAIL_LAYOUT.muted};">${detail}</div>
    </td>
  </tr>`;
}

export function buildAlertEmailCopy(input: {
  triggered: readonly AlertEmailTrigger[];
  assetOrigin: string;
  radarUrl: string;
  legalFooterHtml?: string;
  locale?: AppRequestLocale;
}): { subject: string; text: string; html: string } {
  const { triggered } = input;
  const locale = input.locale ?? "en";
  const copy = alertEmailCopy(locale);
  const count = triggered.length;
  const lines = triggered.map((item) => formatAlertLine(item, locale));
  const subject =
    count === 1 ? copy.subjectOne : fillEmailCopy(copy.subjectMany, { count });
  const headline = count === 1 ? copy.headlineOne : copy.headlineMany;

  const cta = buildWestaraEmailCtaButtonHtml(input.radarUrl, copy.cta);
  const rows = triggered
    .map((item, index) =>
      alertRowHtml(item, index === triggered.length - 1, locale),
    )
    .join("");
  const rowsHtml = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:4px 0 8px 0;">${rows}</table>`;

  return {
    subject,
    text: [
      headline,
      "",
      ...lines.map((line) => `• ${line}`),
      "",
      `${copy.cta}: ${input.radarUrl}`,
    ].join("\n"),
    html: buildWestaraEmailDocumentHtml({
      assetOrigin: input.assetOrigin,
      align: "left",
      preheader: subject,
      legalFooterHtml: input.legalFooterHtml,
      bodyHtml: `${buildWestaraEmailHeadlineHtml(headline)}${rowsHtml}${cta}<p style="${WESTARA_EMAIL_STYLE.whisper}">${escapeEmailHtml(copy.whisper)}</p>`,
    }),
  };
}
