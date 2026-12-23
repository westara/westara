/**
 * Own invoice / receipt mail for a paid Stripe invoice.
 * Pure builder: {subject, html, text}. Every figure comes from the invoice.
 * Sending (test mode only) lives in `invoice-receipt-email.ts`.
 */

import {
  buildWestaraEmailCtaButtonHtml,
  buildWestaraEmailDocumentHtml,
  buildWestaraEmailHeadlineHtml,
  buildWestaraEmailParagraphHtml,
  escapeEmailAttr,
  escapeEmailHtml,
  WESTARA_EMAIL_LAYOUT,
} from "@captain/brand-shared";
import type Stripe from "stripe";

import {
  type AppRequestLocale,
  normalizeAppRequestLocale,
} from "@/lib/i18n/app-request-locale-shared";

export type InvoiceReceiptInput = {
  number: string | null;
  /** Unix seconds. */
  created: number;
  periodStart: number | null;
  periodEnd: number | null;
  /** Minor units. */
  amountPaid: number;
  currency: string;
  hostedInvoiceUrl: string | null;
  invoicePdfUrl: string | null;
  customerEmail: string | null;
  customerName: string | null;
};

type ReceiptCopy = {
  subject: string;
  preheader: string;
  headline: string;
  intro: string;
  numberLabel: string;
  dateLabel: string;
  periodLabel: string;
  amountLabel: string;
  pdfLabel: string;
  ctaLabel: string;
  manageLabel: string;
  /** Shown when neither the hosted invoice nor the PDF is a usable link. */
  missingFile: string;
  intlLocale: string;
};

const RECEIPT_COPY: Record<AppRequestLocale, ReceiptCopy> = {
  de: {
    subject: "Deine Rechnung von Westara",
    preheader: "Danke! Hier findest du deine Rechnung.",
    headline: "Deine Rechnung von Westara",
    intro: "Danke! Hier findest du deine Rechnung.",
    numberLabel: "Rechnungsnummer",
    dateLabel: "Datum",
    periodLabel: "Zeitraum",
    amountLabel: "Betrag (inkl. MwSt.)",
    pdfLabel: "Rechnung als PDF",
    ctaLabel: "Rechnung ansehen",
    manageLabel: "Abo verwalten",
    missingFile:
      "Diese E-Mail enthält keinen Link zur Rechnung. Im Abo kannst du sie öffnen.",
    intlLocale: "de-DE",
  },
  en: {
    subject: "Your invoice from Westara",
    preheader: "Thank you! Here is your invoice.",
    headline: "Your invoice from Westara",
    intro: "Thank you! Here is your invoice.",
    numberLabel: "Invoice number",
    dateLabel: "Date",
    periodLabel: "Period",
    amountLabel: "Amount (incl. VAT)",
    pdfLabel: "Invoice as PDF",
    ctaLabel: "View invoice",
    manageLabel: "Manage subscription",
    missingFile:
      "This email has no link to the invoice. You can open it from your subscription.",
    intlLocale: "en-GB",
  },
  fr: {
    subject: "Votre facture Westara",
    preheader: "Merci ! Voici votre facture.",
    headline: "Votre facture Westara",
    intro: "Merci ! Voici votre facture.",
    numberLabel: "Numéro de facture",
    dateLabel: "Date",
    periodLabel: "Période",
    amountLabel: "Montant (TTC)",
    pdfLabel: "Facture en PDF",
    ctaLabel: "Voir la facture",
    manageLabel: "Gérer l’abonnement",
    missingFile:
      "Cet e-mail ne contient pas de lien vers la facture. Vous pouvez l’ouvrir depuis votre abonnement.",
    intlLocale: "fr-FR",
  },
  es: {
    subject: "Su factura de Westara",
    preheader: "¡Gracias! Aquí tiene su factura.",
    headline: "Su factura de Westara",
    intro: "¡Gracias! Aquí tiene su factura.",
    numberLabel: "Número de factura",
    dateLabel: "Fecha",
    periodLabel: "Periodo",
    amountLabel: "Importe (IVA incl.)",
    pdfLabel: "Factura en PDF",
    ctaLabel: "Ver factura",
    manageLabel: "Gestionar suscripción",
    missingFile:
      "Este correo no incluye un enlace a la factura. Puede abrirla desde su suscripción.",
    intlLocale: "es-ES",
  },
  it: {
    subject: "La Sua fattura Westara",
    preheader: "Grazie! Ecco la Sua fattura.",
    headline: "La Sua fattura Westara",
    intro: "Grazie! Ecco la Sua fattura.",
    numberLabel: "Numero fattura",
    dateLabel: "Data",
    periodLabel: "Periodo",
    amountLabel: "Importo (IVA incl.)",
    pdfLabel: "Fattura in PDF",
    ctaLabel: "Visualizza fattura",
    manageLabel: "Gestisci abbonamento",
    missingFile:
      "Questa e-mail non contiene il link alla fattura. Può aprirla dal Suo abbonamento.",
    intlLocale: "it-IT",
  },
  nl: {
    subject: "Uw factuur van Westara",
    preheader: "Bedankt! Hier vindt u uw factuur.",
    headline: "Uw factuur van Westara",
    intro: "Bedankt! Hier vindt u uw factuur.",
    numberLabel: "Factuurnummer",
    dateLabel: "Datum",
    periodLabel: "Periode",
    amountLabel: "Bedrag (incl. btw)",
    pdfLabel: "Factuur als pdf",
    ctaLabel: "Factuur bekijken",
    manageLabel: "Abonnement beheren",
    missingFile:
      "Deze e-mail bevat geen link naar de factuur. U opent die via uw abonnement.",
    intlLocale: "nl-NL",
  },
  pt: {
    subject: "A sua fatura da Westara",
    preheader: "Obrigado! Aqui está a sua fatura.",
    headline: "A sua fatura da Westara",
    intro: "Obrigado! Aqui está a sua fatura.",
    numberLabel: "Número da fatura",
    dateLabel: "Data",
    periodLabel: "Período",
    amountLabel: "Montante (IVA incl.)",
    pdfLabel: "Fatura em PDF",
    ctaLabel: "Ver fatura",
    manageLabel: "Gerir subscrição",
    missingFile:
      "Este e-mail não inclui a ligação para a fatura. Pode abri-la na sua subscrição.",
    intlLocale: "pt-PT",
  },
  pl: {
    subject: "Twoja faktura od Westara",
    preheader: "Dziękujemy! Oto Twoja faktura.",
    headline: "Twoja faktura od Westara",
    intro: "Dziękujemy! Oto Twoja faktura.",
    numberLabel: "Numer faktury",
    dateLabel: "Data",
    periodLabel: "Okres",
    amountLabel: "Kwota (z VAT)",
    pdfLabel: "Faktura w PDF",
    ctaLabel: "Zobacz fakturę",
    manageLabel: "Zarządzaj subskrypcją",
    missingFile:
      "W tej wiadomości nie ma linku do faktury. Otworzysz ją w subskrypcji.",
    intlLocale: "pl-PL",
  },
  da: {
    subject: "Din faktura fra Westara",
    preheader: "Tak! Her er din faktura.",
    headline: "Din faktura fra Westara",
    intro: "Tak! Her er din faktura.",
    numberLabel: "Fakturanummer",
    dateLabel: "Dato",
    periodLabel: "Periode",
    amountLabel: "Beløb (inkl. moms)",
    pdfLabel: "Faktura som PDF",
    ctaLabel: "Se faktura",
    manageLabel: "Administrer abonnement",
    missingFile:
      "Denne e-mail har ikke et link til fakturaen. Du kan åbne den under dit abonnement.",
    intlLocale: "da-DK",
  },
  el: {
    subject: "Το τιμολόγιό σας από τη Westara",
    preheader: "Ευχαριστούμε! Εδώ είναι το τιμολόγιό σας.",
    headline: "Το τιμολόγιό σας από τη Westara",
    intro: "Ευχαριστούμε! Εδώ είναι το τιμολόγιό σας.",
    numberLabel: "Αριθμός τιμολογίου",
    dateLabel: "Ημερομηνία",
    periodLabel: "Περίοδος",
    amountLabel: "Ποσό (με ΦΠΑ)",
    pdfLabel: "Τιμολόγιο σε PDF",
    ctaLabel: "Προβολή τιμολογίου",
    manageLabel: "Διαχείριση συνδρομής",
    missingFile:
      "Αυτό το email δεν έχει σύνδεσμο για το τιμολόγιο. Μπορείτε να το ανοίξετε από τη συνδρομή σας.",
    intlLocale: "el-GR",
  },
  ru: {
    subject: "Ваш счёт от Westara",
    preheader: "Спасибо! Вот ваш счёт.",
    headline: "Ваш счёт от Westara",
    intro: "Спасибо! Вот ваш счёт.",
    numberLabel: "Номер счёта",
    dateLabel: "Дата",
    periodLabel: "Период",
    amountLabel: "Сумма (с НДС)",
    pdfLabel: "Счёт в PDF",
    ctaLabel: "Открыть счёт",
    manageLabel: "Управлять подпиской",
    missingFile:
      "В этом письме нет ссылки на счёт. Открыть его можно в подписке.",
    intlLocale: "ru-RU",
  },
};

export function invoiceReceiptCopy(locale: AppRequestLocale): ReceiptCopy {
  return RECEIPT_COPY[locale] ?? RECEIPT_COPY.en;
}

const INVOICE_TIME_ZONE = "Europe/Berlin";

/** Amounts are minor units; 2 fraction digits unless the currency says otherwise. */
export function formatInvoiceAmount(
  minorUnits: number,
  currency: string,
  locale: AppRequestLocale,
): string {
  const code = currency.trim().toUpperCase();
  const intlLocale = invoiceReceiptCopy(locale).intlLocale;
  try {
    const format = new Intl.NumberFormat(intlLocale, {
      style: "currency",
      currency: code,
    });
    const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
    return format.format(minorUnits / 10 ** digits);
  } catch {
    return `${(minorUnits / 100).toFixed(2)} ${code}`;
  }
}

function dateParts(
  seconds: number,
  locale: AppRequestLocale,
  withYear: boolean,
): string {
  const copy = invoiceReceiptCopy(locale);
  return new Intl.DateTimeFormat(
    copy.intlLocale,
    locale === "de"
      ? {
          day: "2-digit",
          month: "2-digit",
          ...(withYear ? { year: "numeric" } : {}),
          timeZone: INVOICE_TIME_ZONE,
        }
      : {
          day: "numeric",
          month: "short",
          ...(withYear ? { year: "numeric" } : {}),
          timeZone: INVOICE_TIME_ZONE,
        },
  ).format(new Date(seconds * 1000));
}

export function formatInvoiceDate(
  seconds: number,
  locale: AppRequestLocale,
): string {
  return dateParts(seconds, locale, true);
}

function berlinYear(seconds: number): string {
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    timeZone: INVOICE_TIME_ZONE,
  }).format(new Date(seconds * 1000));
}

/** DE `16.10.–15.11.2026` within a year; otherwise both ends carry the year. */
export function formatInvoicePeriod(
  start: number,
  end: number,
  locale: AppRequestLocale,
): string {
  if (berlinYear(start) === berlinYear(end)) {
    const startLabel = dateParts(start, locale, false);
    const endLabel = dateParts(end, locale, true);
    return locale === "de"
      ? `${startLabel}–${endLabel}`
      : `${startLabel} – ${endLabel}`;
  }
  return `${dateParts(start, locale, true)} – ${dateParts(end, locale, true)}`;
}

/** Map a Stripe invoice onto the mail input. Amount only from the invoice. */
export function invoiceReceiptInputFromStripe(
  invoice: Stripe.Invoice,
): InvoiceReceiptInput {
  const linePeriod = invoice.lines?.data?.[0]?.period;
  const periodStart = linePeriod?.start ?? invoice.period_start ?? null;
  const periodEnd = linePeriod?.end ?? invoice.period_end ?? null;
  return {
    number: invoice.number ?? null,
    created: invoice.created,
    periodStart,
    periodEnd,
    amountPaid: invoice.amount_paid,
    currency: invoice.currency,
    hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
    invoicePdfUrl: invoice.invoice_pdf ?? null,
    customerEmail: invoice.customer_email ?? null,
    customerName: invoice.customer_name ?? null,
  };
}

/** Expanded customer `preferred_locales[0]`, else de. Never reads the DB. */
export function invoiceReceiptLocaleFromStripe(
  invoice: Stripe.Invoice,
): AppRequestLocale {
  const customer = invoice.customer;
  if (customer && typeof customer === "object" && !("deleted" in customer)) {
    const first = customer.preferred_locales?.[0];
    const parsed = normalizeAppRequestLocale(first);
    if (parsed) return parsed;
  }
  return "de";
}

type Fact = { label: string; value: string };

function factsTableHtml(facts: readonly Fact[]): string {
  const rows = facts
    .map(
      (fact) =>
        `<tr><td valign="top" style="padding:0 16px 8px 0;font-family:${WESTARA_EMAIL_LAYOUT.fontFamily};font-size:14px;line-height:1.5;color:${WESTARA_EMAIL_LAYOUT.muted};">${escapeEmailHtml(fact.label)}</td><td valign="top" style="padding:0 0 8px 0;font-family:${WESTARA_EMAIL_LAYOUT.fontFamily};font-size:14px;line-height:1.5;font-weight:600;color:${WESTARA_EMAIL_LAYOUT.ink};">${escapeEmailHtml(fact.value)}</td></tr>`,
    )
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 8px 0;">${rows}</table>`;
}

function textLinkHtml(href: string, label: string): string {
  return `<a href="${escapeEmailAttr(href)}" target="_blank" style="color:${WESTARA_EMAIL_LAYOUT.link};font-family:${WESTARA_EMAIL_LAYOUT.fontFamily};font-size:14px;font-weight:600;text-decoration:underline;">${escapeEmailHtml(label)}</a>`;
}

/** Stripe invoice links only. Anything else is treated as missing. */
function httpUrl(value: string | null): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return trimmed;
  } catch {
    return null;
  }
}

export function buildInvoiceReceiptEmail(input: {
  appOrigin: string;
  locale: AppRequestLocale;
  invoice: InvoiceReceiptInput;
  legalFooterHtml?: string;
  legalFooterText?: string;
}): { subject: string; html: string; text: string } {
  const { invoice } = input;
  const locale = input.locale;
  const copy = invoiceReceiptCopy(locale);
  const origin = input.appOrigin.replace(/\/$/, "");
  const billingUrl = `${origin}/settings/billing`;

  const facts: Fact[] = [];
  const number = invoice.number?.trim();
  if (number) facts.push({ label: copy.numberLabel, value: number });
  facts.push({
    label: copy.dateLabel,
    value: formatInvoiceDate(invoice.created, locale),
  });
  if (invoice.periodStart != null && invoice.periodEnd != null) {
    facts.push({
      label: copy.periodLabel,
      value: formatInvoicePeriod(
        invoice.periodStart,
        invoice.periodEnd,
        locale,
      ),
    });
  }
  const amount = formatInvoiceAmount(
    invoice.amountPaid,
    invoice.currency,
    locale,
  );
  facts.push({
    label: copy.amountLabel,
    value: amount,
  });

  const pdfUrl = httpUrl(invoice.invoicePdfUrl);
  const hostedUrl = httpUrl(invoice.hostedInvoiceUrl);
  const hasFile = Boolean(hostedUrl || pdfUrl);

  const bodyHtml = [
    buildWestaraEmailHeadlineHtml(copy.headline),
    buildWestaraEmailParagraphHtml(escapeEmailHtml(copy.intro)),
    factsTableHtml(facts),
    hostedUrl && pdfUrl
      ? buildWestaraEmailParagraphHtml(textLinkHtml(pdfUrl, copy.pdfLabel))
      : "",
    hostedUrl
      ? buildWestaraEmailCtaButtonHtml(hostedUrl, copy.ctaLabel)
      : pdfUrl
        ? buildWestaraEmailCtaButtonHtml(pdfUrl, copy.pdfLabel)
        : "",
    hasFile
      ? ""
      : buildWestaraEmailParagraphHtml(escapeEmailHtml(copy.missingFile)),
    hasFile
      ? buildWestaraEmailParagraphHtml(
          textLinkHtml(billingUrl, copy.manageLabel),
          "whisper",
        )
      : buildWestaraEmailCtaButtonHtml(billingUrl, copy.manageLabel),
  ].join("");

  const text = [
    copy.intro,
    "",
    ...facts.map((fact) => `${fact.label}: ${fact.value}`),
    ...(pdfUrl ? ["", `${copy.pdfLabel}: ${pdfUrl}`] : []),
    ...(hostedUrl ? [`${copy.ctaLabel}: ${hostedUrl}`] : []),
    ...(!hasFile ? ["", copy.missingFile] : []),
    "",
    `${copy.manageLabel}: ${billingUrl}`,
    ...(input.legalFooterText?.trim()
      ? ["", input.legalFooterText.trim()]
      : []),
  ].join("\n");

  const preheader =
    [number, amount]
      .filter((part): part is string => Boolean(part && part.length > 0))
      .join(" · ") || copy.preheader;

  return {
    subject: copy.subject,
    html: buildWestaraEmailDocumentHtml({
      assetOrigin: origin,
      bodyHtml,
      legalFooterHtml: input.legalFooterHtml,
      align: "left",
      preheader,
      lang: locale,
    }),
    text,
  };
}
