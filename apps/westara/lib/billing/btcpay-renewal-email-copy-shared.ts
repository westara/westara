/**
 * BTCPay renewal reminder copy — one pack per app request locale.
 * Plan wording follows the billing screens (DE Tarif, FR offre, PL pakiet, …).
 * `Pay with Bitcoin` reuses `pages.settingsBillingBitcoin.title`; IT uses the
 * formal imperative.
 */

import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

export type BtcpayRenewalEmailCopy = {
  subject: string;
  headline: string;
  intro: string;
  /** Bold label before the date, colon included. */
  periodLabel: string;
  /** `{period}` */
  preheader: string;
  /** Shown when the period end is not known yet. */
  soon: string;
  cta: string;
  /** Plain-text line before the in-app pay URL, no colon. */
  payInWestara: string;
  /** Plain-text line before the hosted invoice URL, no colon. */
  hostedInvoice: string;
  /** Plain-text line before the billing URL, no colon. */
  openBilling: string;
  settles: string;
  billingLink: string;
};

const COPY: Record<AppRequestLocale, BtcpayRenewalEmailCopy> = {
  en: {
    subject: "Renew your Westara plan with Bitcoin",
    headline: "Renew your plan",
    intro: "Your Bitcoin-paid plan is approaching its renewal date.",
    periodLabel: "Current period ends:",
    preheader: "Current period ends {period}",
    soon: "soon",
    cta: "Pay with Bitcoin / Lightning",
    payInWestara: "Pay in Westara",
    hostedInvoice: "Or open the invoice",
    openBilling: "Or open billing",
    settles: "After payment settles, your plan extends automatically.",
    billingLink: "Open billing settings",
  },
  de: {
    subject: "Verlängere deinen Westara-Tarif mit Bitcoin",
    headline: "Tarif verlängern",
    intro:
      "Dein mit Bitcoin bezahlter Tarif nähert sich dem Verlängerungsdatum.",
    periodLabel: "Aktuelle Periode endet am:",
    preheader: "Aktuelle Periode endet am {period}",
    soon: "bald",
    cta: "Mit Bitcoin / Lightning zahlen",
    payInWestara: "In Westara zahlen",
    hostedInvoice: "Oder die Rechnung öffnen",
    openBilling: "Oder die Abrechnung öffnen",
    settles:
      "Sobald die Zahlung bestätigt ist, verlängert sich dein Tarif automatisch.",
    billingLink: "Abrechnung öffnen",
  },
  es: {
    subject: "Renueve su tarifa de Westara con Bitcoin",
    headline: "Renueve su tarifa",
    intro: "Su tarifa pagada con Bitcoin se acerca a la fecha de renovación.",
    periodLabel: "El periodo actual termina el:",
    preheader: "El periodo actual termina el {period}",
    soon: "pronto",
    cta: "Pagar con Bitcoin / Lightning",
    payInWestara: "Pagar en Westara",
    hostedInvoice: "O abra la factura",
    openBilling: "O abra la facturación",
    settles: "Cuando se confirme el pago, su tarifa se amplía automáticamente.",
    billingLink: "Abrir la facturación",
  },
  fr: {
    subject: "Renouvelez votre offre Westara avec Bitcoin",
    headline: "Renouvelez votre offre",
    intro:
      "Votre offre payée en Bitcoin approche de sa date de renouvellement.",
    periodLabel: "La période en cours se termine le :",
    preheader: "La période en cours se termine le {period}",
    soon: "bientôt",
    cta: "Payer en Bitcoin / Lightning",
    payInWestara: "Payer dans Westara",
    hostedInvoice: "Ou ouvrez la facture",
    openBilling: "Ou ouvrez la facturation",
    settles:
      "Une fois le paiement confirmé, votre offre est prolongée automatiquement.",
    billingLink: "Ouvrir la facturation",
  },
  it: {
    subject: "Rinnovi la Sua offerta Westara con Bitcoin",
    headline: "Rinnovi la Sua offerta",
    intro:
      "La Sua offerta pagata con Bitcoin si avvicina alla data di rinnovo.",
    periodLabel: "Il periodo attuale termina il:",
    preheader: "Il periodo attuale termina il {period}",
    soon: "a breve",
    cta: "Paghi con Bitcoin / Lightning",
    payInWestara: "Paghi in Westara",
    hostedInvoice: "Oppure apra la fattura",
    openBilling: "Oppure apra la fatturazione",
    settles:
      "Dopo la conferma del pagamento, la Sua offerta si prolunga automaticamente.",
    billingLink: "Apra la fatturazione",
  },
  pt: {
    subject: "Renove a sua tarifa Westara com Bitcoin",
    headline: "Renove a sua tarifa",
    intro: "A sua tarifa paga com Bitcoin aproxima-se da data de renovação.",
    periodLabel: "O período atual termina em:",
    preheader: "O período atual termina em {period}",
    soon: "em breve",
    cta: "Pagar com Bitcoin / Lightning",
    payInWestara: "Pagar na Westara",
    hostedInvoice: "Ou abra a fatura",
    openBilling: "Ou abra a faturação",
    settles:
      "Depois de o pagamento ser confirmado, a sua tarifa é prolongada automaticamente.",
    billingLink: "Abrir a faturação",
  },
  nl: {
    subject: "Verleng uw Westara-tarief met Bitcoin",
    headline: "Verleng uw tarief",
    intro: "Uw met Bitcoin betaalde tarief nadert de verlengingsdatum.",
    periodLabel: "De huidige periode eindigt op:",
    preheader: "De huidige periode eindigt op {period}",
    soon: "binnenkort",
    cta: "Betalen met Bitcoin / Lightning",
    payInWestara: "Betalen in Westara",
    hostedInvoice: "Of open de factuur",
    openBilling: "Of open de facturatie",
    settles:
      "Zodra de betaling is bevestigd, wordt uw tarief automatisch verlengd.",
    billingLink: "Facturatie openen",
  },
  da: {
    subject: "Forny dit Westara-abonnement med Bitcoin",
    headline: "Forny dit abonnement",
    intro:
      "Dit abonnement, der er betalt med Bitcoin, nærmer sig fornyelsesdatoen.",
    periodLabel: "Den nuværende periode slutter den:",
    preheader: "Den nuværende periode slutter den {period}",
    soon: "snart",
    cta: "Betal med Bitcoin / Lightning",
    payInWestara: "Betal i Westara",
    hostedInvoice: "Eller åbn fakturaen",
    openBilling: "Eller åbn betalingsoversigten",
    settles:
      "Når betalingen er bekræftet, forlænges dit abonnement automatisk.",
    billingLink: "Åbn betalingsoversigten",
  },
  pl: {
    subject: "Odnów pakiet Westara za pomocą Bitcoin",
    headline: "Odnów pakiet",
    intro: "Twój pakiet opłacany w Bitcoin zbliża się do daty odnowienia.",
    periodLabel: "Bieżący okres kończy się:",
    preheader: "Bieżący okres kończy się {period}",
    soon: "wkrótce",
    cta: "Zapłać Bitcoinem / Lightning",
    payInWestara: "Zapłać w Westara",
    hostedInvoice: "Lub otwórz fakturę",
    openBilling: "Lub otwórz rozliczenia",
    settles:
      "Po potwierdzeniu płatności Twój pakiet zostanie przedłużony automatycznie.",
    billingLink: "Otwórz rozliczenia",
  },
  el: {
    subject: "Ανανεώστε το πακέτο σας στη Westara με Bitcoin",
    headline: "Ανανεώστε το πακέτο σας",
    intro:
      "Το πακέτο σας, που πληρώνεται με Bitcoin, πλησιάζει στην ημερομηνία ανανέωσης.",
    periodLabel: "Η τρέχουσα περίοδος λήγει στις:",
    preheader: "Η τρέχουσα περίοδος λήγει στις {period}",
    soon: "σύντομα",
    cta: "Πληρωμή με Bitcoin / Lightning",
    payInWestara: "Πληρωμή στη Westara",
    hostedInvoice: "Ή ανοίξτε το τιμολόγιο",
    openBilling: "Ή ανοίξτε τη χρέωση",
    settles:
      "Μόλις επιβεβαιωθεί η πληρωμή, το πακέτο σας παρατείνεται αυτόματα.",
    billingLink: "Άνοιγμα χρέωσης",
  },
  ru: {
    subject: "Продлите тариф Westara через Bitcoin",
    headline: "Продлите тариф",
    intro: "Ваш тариф, оплаченный через Bitcoin, скоро нужно продлить.",
    periodLabel: "Текущий период заканчивается:",
    preheader: "Текущий период заканчивается {period}",
    soon: "скоро",
    cta: "Оплата Bitcoin / Lightning",
    payInWestara: "Оплатить в Westara",
    hostedInvoice: "Или откройте счёт",
    openBilling: "Или откройте оплату",
    settles: "После подтверждения платежа тариф продлится автоматически.",
    billingLink: "Открыть оплату",
  },
};

export const BTCPAY_RENEWAL_EMAIL_COPY = COPY;

export function btcpayRenewalEmailCopy(
  locale: AppRequestLocale,
): BtcpayRenewalEmailCopy {
  return COPY[locale] ?? COPY.en;
}
