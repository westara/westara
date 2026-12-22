/**
 * Public cancellation notices. Pure. No Stripe, no database.
 * The caller receipt is identical for every address in a locale.
 */

import type { CaptainLocale } from "@/lib/i18n/config";

type Notice = { subject: string; text: string };

const CALLER_RECEIPT: Record<CaptainLocale, Notice> = {
  de: {
    subject: "Deine Kündigungserklärung ist eingegangen",
    text: "Wir haben deine Kündigungserklärung erhalten.",
  },
  en: {
    subject: "We have received your cancellation declaration",
    text: "We have received your cancellation declaration.",
  },
  es: {
    subject: "Hemos recibido su declaración de cancelación",
    text: "Hemos recibido su declaración de cancelación.",
  },
  fr: {
    subject: "Nous avons reçu votre déclaration de résiliation",
    text: "Nous avons reçu votre déclaration de résiliation.",
  },
  it: {
    subject: "Abbiamo ricevuto la Sua dichiarazione di disdetta",
    text: "Abbiamo ricevuto la Sua dichiarazione di disdetta.",
  },
  pt: {
    subject: "Recebemos a sua declaração de cancelamento",
    text: "Recebemos a sua declaração de cancelamento.",
  },
  nl: {
    subject: "We hebben je opzeggingsverklaring ontvangen",
    text: "We hebben je opzeggingsverklaring ontvangen.",
  },
  da: {
    subject: "Vi har modtaget din opsigelseserklæring",
    text: "Vi har modtaget din opsigelseserklæring.",
  },
  pl: {
    subject: "Otrzymaliśmy Twoje oświadczenie o wypowiedzeniu",
    text: "Otrzymaliśmy Twoje oświadczenie o wypowiedzeniu.",
  },
  el: {
    subject: "Λάβαμε τη δήλωση καταγγελίας σας",
    text: "Λάβαμε τη δήλωση καταγγελίας σας.",
  },
  ru: {
    subject: "Мы получили ваше заявление о расторжении",
    text: "Мы получили ваше заявление о расторжении.",
  },
};

const ACCOUNT_RECORDED: Record<CaptainLocale, Notice> = {
  de: {
    subject: "Kündigungserklärung für dein Konto",
    text: "Für dieses Konto liegt eine Kündigungserklärung vor. Wir haben sie gespeichert.",
  },
  en: {
    subject: "Cancellation declaration for your account",
    text: "A cancellation declaration is on file for this account. We have saved it.",
  },
  es: {
    subject: "Declaración de cancelación de su cuenta",
    text: "Hay una declaración de cancelación para esta cuenta. La hemos guardado.",
  },
  fr: {
    subject: "Déclaration de résiliation pour votre compte",
    text: "Une déclaration de résiliation concerne ce compte. Nous l’avons enregistrée.",
  },
  it: {
    subject: "Dichiarazione di disdetta per il Suo account",
    text: "Per questo account c’è una dichiarazione di disdetta. L’abbiamo salvata.",
  },
  pt: {
    subject: "Declaração de cancelamento da sua conta",
    text: "Existe uma declaração de cancelamento para esta conta. Guardámo-la.",
  },
  nl: {
    subject: "Opzeggingsverklaring voor je account",
    text: "Voor dit account ligt een opzeggingsverklaring. We hebben die opgeslagen.",
  },
  da: {
    subject: "Opsigelseserklæring for din konto",
    text: "Der ligger en opsigelseserklæring for denne konto. Vi har gemt den.",
  },
  pl: {
    subject: "Oświadczenie o wypowiedzeniu konta",
    text: "Dla tego konta jest oświadczenie o wypowiedzeniu. Zapisaliśmy je.",
  },
  el: {
    subject: "Δήλωση καταγγελίας για τον λογαριασμό σας",
    text: "Για αυτόν τον λογαριασμό υπάρχει δήλωση καταγγελίας. Την αποθηκεύσαμε.",
  },
  ru: {
    subject: "Заявление о расторжении для вашей учётной записи",
    text: "Для этой учётной записи есть заявление о расторжении. Мы его сохранили.",
  },
};

const ACCOUNT_LINK: Record<
  CaptainLocale,
  { subject: string; text: (url: string) => string }
> = {
  de: {
    subject: "Bitte bestätige die Kündigung deines Kontos",
    text: (url) =>
      `Für dieses Konto liegt eine Kündigungserklärung vor. Bestätige sie innerhalb von 24 Stunden. Der Link gilt einmal.\n\n${url}`,
  },
  en: {
    subject: "Please confirm the cancellation of your account",
    text: (url) =>
      `A cancellation declaration is on file for this account. Confirm it within 24 hours. The link works once.\n\n${url}`,
  },
  es: {
    subject: "Confirme la cancelación de su cuenta",
    text: (url) =>
      `Hay una declaración de cancelación para esta cuenta. Confírmela en un plazo de 24 horas. El enlace sirve una sola vez.\n\n${url}`,
  },
  fr: {
    subject: "Veuillez confirmer la résiliation de votre compte",
    text: (url) =>
      `Une déclaration de résiliation concerne ce compte. Confirmez-la sous 24 heures. Le lien fonctionne une seule fois.\n\n${url}`,
  },
  it: {
    subject: "Confermi la disdetta del Suo account",
    text: (url) =>
      `Per questo account c’è una dichiarazione di disdetta. La confermi entro 24 ore. Il link vale una sola volta.\n\n${url}`,
  },
  pt: {
    subject: "Confirme o cancelamento da sua conta",
    text: (url) =>
      `Existe uma declaração de cancelamento para esta conta. Confirme-a no prazo de 24 horas. A ligação funciona uma vez.\n\n${url}`,
  },
  nl: {
    subject: "Bevestig de opzegging van je account",
    text: (url) =>
      `Voor dit account ligt een opzeggingsverklaring. Bevestig die binnen 24 uur. De link werkt één keer.\n\n${url}`,
  },
  da: {
    subject: "Bekræft opsigelsen af din konto",
    text: (url) =>
      `Der ligger en opsigelseserklæring for denne konto. Bekræft den inden for 24 timer. Linket virker én gang.\n\n${url}`,
  },
  pl: {
    subject: "Potwierdź wypowiedzenie konta",
    text: (url) =>
      `Dla tego konta jest oświadczenie o wypowiedzeniu. Potwierdź je w ciągu 24 godzin. Link działa raz.\n\n${url}`,
  },
  el: {
    subject: "Επιβεβαιώστε την καταγγελία του λογαριασμού σας",
    text: (url) =>
      `Για αυτόν τον λογαριασμό υπάρχει δήλωση καταγγελίας. Επιβεβαιώστε την μέσα σε 24 ώρες. Ο σύνδεσμος ισχύει μία φορά.\n\n${url}`,
  },
  ru: {
    subject: "Подтвердите расторжение вашей учётной записи",
    text: (url) =>
      `Для этой учётной записи есть заявление о расторжении. Подтвердите его в течение 24 часов. Ссылка действует один раз.\n\n${url}`,
  },
};

/** Neutral receipt for the caller-supplied address. Ignores which address it was. */
export function cancellationCallerReceipt(locale: CaptainLocale): Notice {
  return CALLER_RECEIPT[locale];
}

/** Account inbox when no Stripe confirm link is issued. */
export function cancellationAccountRecordedNotice(
  locale: CaptainLocale,
): Notice {
  return ACCOUNT_RECORDED[locale];
}

/** Account inbox only. The url is the single-use confirm link. */
export function cancellationAccountLinkNotice(
  locale: CaptainLocale,
  url: string,
): Notice {
  const copy = ACCOUNT_LINK[locale];
  return { subject: copy.subject, text: copy.text(url) };
}
