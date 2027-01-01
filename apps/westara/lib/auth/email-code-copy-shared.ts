/** The sign-in code in the emailed letter, next to the button. All locales. */
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

export type EmailCodeCopy = {
  /** Stands above the digits. */
  intro: string;
  /** Lifetime, same browser, and the warning not to pass it on. */
  note: string;
};

const COPY: Record<AppRequestLocale, EmailCodeCopy> = {
  en: {
    intro: "Or enter this code on the page where you asked for this email:",
    note: "Valid for 10 minutes. Never share it, not even with Westara.",
  },
  de: {
    intro:
      "Oder gib diesen Code auf der Seite ein, auf der du die E-Mail angefordert hast:",
    note: "10 Minuten gültig. Gib ihn nie weiter, auch nicht an Westara.",
  },
  es: {
    intro: "O introduzca este código en la página donde solicitó este correo:",
    note: "Válido 10 minutos. No lo comparta nunca, tampoco con Westara.",
  },
  fr: {
    intro: "Ou saisissez ce code sur la page où vous avez demandé cet e-mail :",
    note: "Valable 10 minutes. Ne le partagez jamais, même avec Westara.",
  },
  it: {
    intro:
      "Oppure inserisca questo codice nella pagina in cui ha richiesto l’e-mail:",
    note: "Valido 10 minuti. Non lo condivida mai, nemmeno con Westara.",
  },
  pt: {
    intro: "Ou introduza este código na página onde pediu este e-mail:",
    note: "Válido durante 10 minutos. Nunca o partilhe, nem com a Westara.",
  },
  nl: {
    intro: "Of vul deze code in op de pagina waar u deze e-mail aanvroeg:",
    note: "10 minuten geldig. Deel hem nooit, ook niet met Westara.",
  },
  da: {
    intro: "Eller indtast denne kode på siden, hvor du bad om mailen:",
    note: "Gyldig i 10 minutter. Del den aldrig, heller ikke med Westara.",
  },
  pl: {
    intro:
      "Albo wpisz ten kod na stronie, na której poproszono o tę wiadomość:",
    note: "Ważny 10 minut. Nigdy go nie udostępniaj, nawet firmie Westara.",
  },
  el: {
    intro:
      "Ή πληκτρολογήστε αυτόν τον κωδικό στη σελίδα όπου ζητήσατε το e-mail:",
    note: "Ισχύει για 10 λεπτά. Μην τον δώσετε ποτέ, ούτε στη Westara.",
  },
  ru: {
    intro: "Или введите этот код на странице, где вы запросили письмо:",
    note: "Действует 10 минут. Никому его не сообщайте, даже Westara.",
  },
};

export function emailCodeCopy(locale: AppRequestLocale): EmailCodeCopy {
  return COPY[locale] ?? COPY.en;
}
