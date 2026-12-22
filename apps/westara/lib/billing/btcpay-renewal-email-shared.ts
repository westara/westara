/**
 * BTCPay renewal reminder — same lockup as auth / invite mail.
 * Copy lives in `btcpay-renewal-email-copy-shared.ts` (all app locales).
 */

import {
  buildWestaraBrandedEmailHtml,
  buildWestaraEmailCtaButtonHtml,
  escapeEmailAttr,
  escapeEmailHtml,
  WESTARA_EMAIL_LAYOUT,
} from "@captain/brand-shared";

import { btcpayRenewalEmailCopy } from "@/lib/billing/btcpay-renewal-email-copy-shared";
import { fillEmailCopy } from "@/lib/email/email-copy-fill-shared";
import {
  type AppRequestLocale,
  formatLocaleForAppRequestLocale,
} from "@/lib/i18n/app-request-locale-shared";

/** ISO `YYYY-MM-DD` → `1 Sep 2026`; other labels pass through. */
export function formatRenewalPeriodLabel(
  raw: string,
  locale: AppRequestLocale = "en",
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
  if (!match) return raw;
  const date = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return raw;
  const tag =
    locale === "en" ? "en-GB" : formatLocaleForAppRequestLocale(locale);
  return new Intl.DateTimeFormat(tag, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function buildBtcpayRenewalEmailCopy(input: {
  assetOrigin: string;
  periodLabel: string;
  invoiceUrl: string;
  billingUrl: string;
  hostedInvoiceUrl?: string;
  legalFooterHtml?: string;
  locale?: AppRequestLocale;
}): { subject: string; text: string; html: string } {
  const locale = input.locale ?? "en";
  const copy = btcpayRenewalEmailCopy(locale);
  const periodText = formatRenewalPeriodLabel(
    input.periodLabel.trim() === "soon" ? copy.soon : input.periodLabel,
    locale,
  );
  const period = escapeEmailHtml(periodText);
  const billingHref = escapeEmailAttr(input.billingUrl);
  const cta = buildWestaraEmailCtaButtonHtml(input.invoiceUrl, copy.cta);
  const hosted = input.hostedInvoiceUrl?.trim();
  const introHtml = `${escapeEmailHtml(copy.intro)}<br /><br /><strong>${escapeEmailHtml(copy.periodLabel)}</strong> ${period}`;
  const expiresHtml = `${escapeEmailHtml(copy.settles)}<br /><br /><a href="${billingHref}" style="color:${WESTARA_EMAIL_LAYOUT.whisper};font-family:${WESTARA_EMAIL_LAYOUT.fontFamily};font-size:13px;font-weight:500;text-decoration:none;">${escapeEmailHtml(copy.billingLink)}</a>`;

  return {
    subject: copy.subject,
    text: [
      copy.intro,
      "",
      `${copy.periodLabel} ${periodText}`,
      `${copy.payInWestara}: ${input.invoiceUrl}`,
      ...(hosted ? [`${copy.hostedInvoice}: ${hosted}`] : []),
      "",
      `${copy.openBilling}: ${input.billingUrl}`,
      "",
      copy.settles,
    ].join("\n"),
    html: buildWestaraBrandedEmailHtml({
      assetOrigin: input.assetOrigin,
      headline: copy.headline,
      introHtml,
      ctaHtml: cta,
      expiresHtml,
      legalFooterHtml: input.legalFooterHtml,
      preheader: fillEmailCopy(copy.preheader, { period: periodText }),
      align: "center",
    }),
  };
}
