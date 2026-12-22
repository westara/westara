/**
 * Contract notice-by mail copy — one pack per app request locale.
 * Headline wording reuses `pages.budgetContracts.noticeSoon`, the CTA reads
 * "Open Contracts" per locale, and "Profile" follows `nav.items.profile`.
 * Westara does not send the letter — that sentence is a product fact, not a promise.
 */

import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

export type ContractNoticeEmailCopy = {
  subjectOne: string;
  /** `{count}` (always 2 or more) */
  subjectMany: string;
  headlineOne: string;
  headlineMany: string;
  cta: string;
  whisper: string;
};

const COPY: Record<AppRequestLocale, ContractNoticeEmailCopy> = {
  en: {
    subjectOne: "A contract notice-by is in the next 14 days",
    subjectMany: "{count} contract notice-by dates in the next 14 days",
    headlineOne: "Notice-by in 14 days",
    headlineMany: "Notice-by dates in the next 14 days",
    cta: "Open Contracts",
    whisper:
      "Westara does not send the letter. You can turn these emails off in Profile.",
  },
  de: {
    subjectOne: "Eine Kündigungsfrist endet in den nächsten 14 Tagen",
    subjectMany: "{count} Kündigungsfristen enden in den nächsten 14 Tagen",
    headlineOne: "Kündigungsfrist in 14 Tagen",
    headlineMany: "Kündigungsfristen in den nächsten 14 Tagen",
    cta: "Verträge öffnen",
    whisper:
      "Westara verschickt das Schreiben nicht. Du kannst diese E-Mails im Profil ausschalten.",
  },
  es: {
    subjectOne: "Un plazo de preaviso vence en los próximos 14 días",
    subjectMany: "{count} plazos de preaviso vencen en los próximos 14 días",
    headlineOne: "Preaviso en 14 días",
    headlineMany: "Plazos de preaviso en los próximos 14 días",
    cta: "Abrir contratos",
    whisper:
      "Westara no envía la carta. Puede desactivar estos correos en Perfil.",
  },
  fr: {
    subjectOne: "Un délai de préavis arrive dans les 14 prochains jours",
    subjectMany:
      "{count} délais de préavis arrivent dans les 14 prochains jours",
    headlineOne: "Préavis dans 14 jours",
    headlineMany: "Délais de résiliation dans les 14 prochains jours",
    cta: "Ouvrir les contrats",
    whisper:
      "Westara n’envoie pas le courrier. Vous pouvez désactiver ces e-mails dans Profil.",
  },
  it: {
    subjectOne: "Un termine di preavviso scade nei prossimi 14 giorni",
    subjectMany: "{count} termini di preavviso scadono nei prossimi 14 giorni",
    headlineOne: "Preavviso tra 14 giorni",
    headlineMany: "Termini di disdetta nei prossimi 14 giorni",
    cta: "Aprire i contratti",
    whisper:
      "Westara non invia la lettera. Può disattivare queste e-mail in Profilo.",
  },
  pt: {
    subjectOne: "Um prazo de aviso prévio termina nos próximos 14 dias",
    subjectMany: "{count} prazos de aviso prévio terminam nos próximos 14 dias",
    headlineOne: "Aviso prévio em 14 dias",
    headlineMany: "Prazos de rescisão nos próximos 14 dias",
    cta: "Abrir contratos",
    whisper:
      "A Westara não envia a carta. Pode desativar estes e-mails em Perfil.",
  },
  nl: {
    subjectOne: "Een opzegtermijn loopt af in de komende 14 dagen",
    subjectMany: "{count} opzegtermijnen lopen af in de komende 14 dagen",
    headlineOne: "Opzegtermijn over 14 dagen",
    headlineMany: "Opzegtermijnen in de komende 14 dagen",
    cta: "Contracten openen",
    whisper:
      "Westara verstuurt de brief niet. U kunt deze e-mails uitschakelen in Profiel.",
  },
  da: {
    subjectOne: "En opsigelsesfrist udløber inden for de næste 14 dage",
    subjectMany: "{count} opsigelsesfrister udløber inden for de næste 14 dage",
    headlineOne: "Opsigelsesfrist om 14 dage",
    headlineMany: "Opsigelsesfrister i de næste 14 dage",
    cta: "Åbn kontrakter",
    whisper:
      "Westara sender ikke brevet. Du kan slå disse mails fra under Profil.",
  },
  pl: {
    subjectOne: "Termin wypowiedzenia upływa w ciągu najbliższych 14 dni",
    subjectMany: "Terminy wypowiedzenia w ciągu 14 dni: {count}",
    headlineOne: "Termin wypowiedzenia za 14 dni",
    headlineMany: "Terminy wypowiedzenia w ciągu najbliższych 14 dni",
    cta: "Otwórz umowy",
    whisper: "Westara nie wysyła pisma. Możesz wyłączyć te e-maile w Profilu.",
  },
  el: {
    subjectOne: "Μια προθεσμία καταγγελίας λήγει μέσα στις επόμενες 14 ημέρες",
    subjectMany: "Προθεσμίες καταγγελίας μέσα στις επόμενες 14 ημέρες: {count}",
    headlineOne: "Προθεσμία καταγγελίας σε 14 ημέρες",
    headlineMany: "Προθεσμίες καταγγελίας μέσα στις επόμενες 14 ημέρες",
    cta: "Άνοιγμα συμβολαίων",
    whisper:
      "Η Westara δεν στέλνει την επιστολή. Μπορείτε να απενεργοποιήσετε αυτά τα e-mail στο Προφίλ.",
  },
  ru: {
    subjectOne: "Срок уведомления истекает в ближайшие 14 дней",
    subjectMany: "Сроки уведомления в ближайшие 14 дней: {count}",
    headlineOne: "Срок уведомления через 14 дней",
    headlineMany: "Сроки расторжения в ближайшие 14 дней",
    cta: "Открыть договоры",
    whisper:
      "Westara не отправляет письмо. Эти письма можно отключить в разделе «Профиль».",
  },
};

export const CONTRACT_NOTICE_EMAIL_COPY = COPY;

export function contractNoticeEmailCopy(
  locale: AppRequestLocale,
): ContractNoticeEmailCopy {
  return COPY[locale] ?? COPY.en;
}
