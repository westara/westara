/**
 * The two letters of an email change: the link to the new address, and a
 * notice to the current one. No marketing footer line in the notice.
 * Wording is a draft until Legal and native speakers have read it.
 */

import { applyAuthMailAddress } from "@/lib/auth/auth-email-copy-shared";
import { buildSecurityNoticeEmail } from "@/lib/auth/captain-session-email-shared";
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

type EmailChangeCopy = {
  link: {
    subject: string;
    headline: string;
    /** `{email}` is the new address. */
    intro: string;
    ctaLabel: string;
    expires: string;
    ignore: string;
  };
  notice: {
    subject: string;
    headline: string;
    intro: string;
    emailLabel: string;
    timeLabel: string;
    calm: string;
    warningBefore: string;
    actionLabel: string;
    warningAfter: string;
  };
};

const COPY: Record<AppRequestLocale, EmailChangeCopy> = {
  en: {
    link: {
      subject: "Confirm your new sign-in email for Westara",
      headline: "Confirm your new email",
      intro: "Please confirm {email} as the new sign-in email for Westara.",
      ctaLabel: "Confirm new email",
      expires:
        "The link is valid for 24 hours. The current email keeps working until you confirm.",
      ignore:
        "You did not ask for this? Then ignore this email. Nothing changes.",
    },
    notice: {
      subject: "Your Westara sign-in email is about to change",
      headline: "New sign-in email requested",
      intro:
        "A new sign-in email was requested for your account. This address keeps working until the new one is confirmed.",
      emailLabel: "New email",
      timeLabel: "Time",
      calm: "If this was you, open the link we sent to the new address.",
      warningBefore: "Was this not you? ",
      actionLabel: "Open security settings",
      warningAfter: ", cancel the change there and set a new password.",
    },
  },
  de: {
    link: {
      subject: "Bestätige deine neue Anmelde-E-Mail für Westara",
      headline: "Neue E-Mail bestätigen",
      intro: "Bitte bestätige {email} als neue Anmelde-E-Mail für Westara.",
      ctaLabel: "Neue E-Mail bestätigen",
      expires:
        "Der Link ist 24 Stunden gültig. Bis du bestätigst, gilt die bisherige E-Mail.",
      ignore:
        "Du hast das nicht angefordert? Dann ignoriere diese E-Mail. Es ändert sich nichts.",
    },
    notice: {
      subject: "Deine Westara-Anmelde-E-Mail soll geändert werden",
      headline: "Neue Anmelde-E-Mail angefordert",
      intro:
        "Für dein Konto wurde eine neue Anmelde-E-Mail angefordert. Diese Adresse gilt weiter, bis die neue bestätigt ist.",
      emailLabel: "Neue E-Mail",
      timeLabel: "Zeit",
      calm: "Wenn du das warst, öffne den Link, den wir an die neue Adresse geschickt haben.",
      warningBefore: "Warst du das nicht? ",
      actionLabel: "Sicherheitseinstellungen öffnen",
      warningAfter:
        ", die Änderung dort abbrechen und ein neues Passwort setzen.",
    },
  },
  es: {
    link: {
      subject: "Confirme su nuevo correo de acceso a Westara",
      headline: "Confirme su nuevo correo",
      intro: "Confirme {email} como nuevo correo de acceso a Westara.",
      ctaLabel: "Confirmar el nuevo correo",
      expires:
        "El enlace es válido durante 24 horas. El correo actual sigue funcionando hasta que confirme.",
      ignore: "¿No lo ha solicitado usted? Ignore este correo. No cambia nada.",
    },
    notice: {
      subject: "Se ha solicitado cambiar su correo de acceso a Westara",
      headline: "Nuevo correo de acceso solicitado",
      intro:
        "Se ha solicitado un nuevo correo de acceso para su cuenta. Esta dirección sigue funcionando hasta que se confirme la nueva.",
      emailLabel: "Nuevo correo",
      timeLabel: "Hora",
      calm: "Si ha sido usted, abra el enlace que enviamos a la nueva dirección.",
      warningBefore: "¿No ha sido usted? ",
      actionLabel: "Abrir los ajustes de seguridad",
      warningAfter:
        ", cancele allí el cambio y establezca una nueva contraseña.",
    },
  },
  fr: {
    link: {
      subject: "Confirmez votre nouvel e-mail de connexion Westara",
      headline: "Confirmez votre nouvel e-mail",
      intro:
        "Veuillez confirmer {email} comme nouvel e-mail de connexion à Westara.",
      ctaLabel: "Confirmer le nouvel e-mail",
      expires:
        "Le lien est valable 24 heures. L’e-mail actuel reste valable jusqu’à votre confirmation.",
      ignore: "Vous n’avez rien demandé ? Ignorez cet e-mail. Rien ne change.",
    },
    notice: {
      subject: "Changement de votre e-mail de connexion Westara demandé",
      headline: "Nouvel e-mail de connexion demandé",
      intro:
        "Un nouvel e-mail de connexion a été demandé pour votre compte. Cette adresse reste valable jusqu’à la confirmation de la nouvelle.",
      emailLabel: "Nouvel e-mail",
      timeLabel: "Heure",
      calm: "Si c’était vous, ouvrez le lien envoyé à la nouvelle adresse.",
      warningBefore: "Ce n’était pas vous ? ",
      actionLabel: "Ouvrir les réglages de sécurité",
      warningAfter:
        ", annulez-y le changement et définissez un nouveau mot de passe.",
    },
  },
  it: {
    link: {
      subject: "Confermi la Sua nuova e-mail di accesso a Westara",
      headline: "Confermi la nuova e-mail",
      intro: "Confermi {email} come nuova e-mail di accesso a Westara.",
      ctaLabel: "Conferma la nuova e-mail",
      expires:
        "Il link è valido per 24 ore. L’e-mail attuale resta valida fino alla Sua conferma.",
      ignore: "Non l’ha richiesto Lei? Ignori questa e-mail. Non cambia nulla.",
    },
    notice: {
      subject: "Richiesta di cambio della Sua e-mail di accesso a Westara",
      headline: "Nuova e-mail di accesso richiesta",
      intro:
        "È stata richiesta una nuova e-mail di accesso per il Suo account. Questo indirizzo resta valido finché il nuovo non è confermato.",
      emailLabel: "Nuova e-mail",
      timeLabel: "Ora",
      calm: "Se è stato Lei, apra il link che abbiamo inviato al nuovo indirizzo.",
      warningBefore: "Non è stato Lei? ",
      actionLabel: "Apra le impostazioni di sicurezza",
      warningAfter: ", annulli lì la modifica e imposti una nuova password.",
    },
  },
  pt: {
    link: {
      subject: "Confirme o novo e-mail de início de sessão na Westara",
      headline: "Confirme o novo e-mail",
      intro:
        "Confirme {email} como novo e-mail de início de sessão na Westara.",
      ctaLabel: "Confirmar o novo e-mail",
      expires:
        "A ligação é válida durante 24 horas. O e-mail atual continua a funcionar até confirmar.",
      ignore: "Não fez este pedido? Ignore este e-mail. Nada muda.",
    },
    notice: {
      subject:
        "Pedido de alteração do seu e-mail de início de sessão na Westara",
      headline: "Novo e-mail de início de sessão pedido",
      intro:
        "Foi pedido um novo e-mail de início de sessão para a sua conta. Este endereço continua a funcionar até o novo ser confirmado.",
      emailLabel: "Novo e-mail",
      timeLabel: "Hora",
      calm: "Se foi você, abra a ligação que enviámos para o novo endereço.",
      warningBefore: "Não foi você? ",
      actionLabel: "Abrir as definições de segurança",
      warningAfter: ", cancele aí a alteração e defina uma nova palavra-passe.",
    },
  },
  nl: {
    link: {
      subject: "Bevestig uw nieuwe aanmeldadres voor Westara",
      headline: "Bevestig uw nieuwe e-mailadres",
      intro: "Bevestig {email} als nieuw aanmeldadres voor Westara.",
      ctaLabel: "Nieuw e-mailadres bevestigen",
      expires:
        "De link is 24 uur geldig. Het huidige e-mailadres blijft werken tot u bevestigt.",
      ignore:
        "Hebt u dit niet aangevraagd? Negeer dan deze e-mail. Er verandert niets.",
    },
    notice: {
      subject: "Wijziging van uw Westara-aanmeldadres aangevraagd",
      headline: "Nieuw aanmeldadres aangevraagd",
      intro:
        "Voor uw account is een nieuw aanmeldadres aangevraagd. Dit adres blijft werken tot het nieuwe is bevestigd.",
      emailLabel: "Nieuw e-mailadres",
      timeLabel: "Tijd",
      calm: "Als u dit was, open dan de link die we naar het nieuwe adres hebben gestuurd.",
      warningBefore: "Was u dit niet? ",
      actionLabel: "Open de beveiligingsinstellingen",
      warningAfter:
        ", annuleer daar de wijziging en stel een nieuw wachtwoord in.",
    },
  },
  da: {
    link: {
      subject: "Bekræft din nye login-e-mail til Westara",
      headline: "Bekræft din nye e-mail",
      intro: "Bekræft {email} som din nye login-e-mail til Westara.",
      ctaLabel: "Bekræft ny e-mail",
      expires:
        "Linket gælder i 24 timer. Den nuværende e-mail virker, indtil du bekræfter.",
      ignore:
        "Har du ikke bedt om dette? Så ignorer denne e-mail. Der ændres ikke noget.",
    },
    notice: {
      subject: "Der er bedt om at ændre din login-e-mail til Westara",
      headline: "Ny login-e-mail ønsket",
      intro:
        "Der er bedt om en ny login-e-mail til din konto. Denne adresse virker, indtil den nye er bekræftet.",
      emailLabel: "Ny e-mail",
      timeLabel: "Tid",
      calm: "Hvis det var dig, så åbn linket, vi har sendt til den nye adresse.",
      warningBefore: "Var det ikke dig? ",
      actionLabel: "Åbn sikkerhedsindstillinger",
      warningAfter: ", annuller ændringen der, og vælg en ny adgangskode.",
    },
  },
  pl: {
    link: {
      subject: "Potwierdź nowy e-mail logowania do Westara",
      headline: "Potwierdź nowy e-mail",
      intro: "Potwierdź {email} jako nowy e-mail logowania do Westara.",
      ctaLabel: "Potwierdź nowy e-mail",
      expires:
        "Link jest ważny 24 godziny. Do czasu potwierdzenia działa obecny e-mail.",
      ignore: "To nie Twoja prośba? Zignoruj tę wiadomość. Nic się nie zmieni.",
    },
    notice: {
      subject: "Prośba o zmianę Twojego e-maila logowania do Westara",
      headline: "Prośba o nowy e-mail logowania",
      intro:
        "Dla Twojego konta poproszono o nowy e-mail logowania. Ten adres działa, dopóki nowy nie zostanie potwierdzony.",
      emailLabel: "Nowy e-mail",
      timeLabel: "Czas",
      calm: "Jeśli to Twoja zmiana, otwórz link wysłany na nowy adres.",
      warningBefore: "To nie Ty? ",
      actionLabel: "Otwórz ustawienia bezpieczeństwa",
      warningAfter: ", anuluj tam zmianę i ustaw nowe hasło.",
    },
  },
  el: {
    link: {
      subject: "Επιβεβαιώστε το νέο email σύνδεσης στη Westara",
      headline: "Επιβεβαιώστε το νέο email",
      intro: "Επιβεβαιώστε το {email} ως νέο email σύνδεσης στη Westara.",
      ctaLabel: "Επιβεβαίωση νέου email",
      expires:
        "Ο σύνδεσμος ισχύει για 24 ώρες. Το τρέχον email ισχύει μέχρι να επιβεβαιώσετε.",
      ignore:
        "Δεν το ζητήσατε εσείς; Αγνοήστε αυτό το email. Δεν αλλάζει τίποτα.",
    },
    notice: {
      subject: "Ζητήθηκε αλλαγή του email σύνδεσής σας στη Westara",
      headline: "Ζητήθηκε νέο email σύνδεσης",
      intro:
        "Ζητήθηκε νέο email σύνδεσης για τον λογαριασμό σας. Αυτή η διεύθυνση ισχύει μέχρι να επιβεβαιωθεί η νέα.",
      emailLabel: "Νέο email",
      timeLabel: "Ώρα",
      calm: "Αν ήσασταν εσείς, ανοίξτε τον σύνδεσμο που στείλαμε στη νέα διεύθυνση.",
      warningBefore: "Δεν ήσασταν εσείς; ",
      actionLabel: "Ανοίξτε τις ρυθμίσεις ασφαλείας",
      warningAfter:
        ", ακυρώστε εκεί την αλλαγή και ορίστε νέο κωδικό πρόσβασης.",
    },
  },
  ru: {
    link: {
      subject: "Подтвердите новый адрес для входа в Westara",
      headline: "Подтвердите новый адрес",
      intro: "Подтвердите {email} как новый адрес для входа в Westara.",
      ctaLabel: "Подтвердить новый адрес",
      expires:
        "Ссылка действует 24 часа. До подтверждения работает прежний адрес.",
      ignore:
        "Вы этого не запрашивали? Не обращайте внимания на письмо. Ничего не изменится.",
    },
    notice: {
      subject: "Запрошена смена адреса для входа в Westara",
      headline: "Запрошен новый адрес для входа",
      intro:
        "Для вашего аккаунта запрошен новый адрес для входа. Этот адрес работает, пока новый не подтверждён.",
      emailLabel: "Новый адрес",
      timeLabel: "Время",
      calm: "Если это были вы, откройте ссылку, которую мы отправили на новый адрес.",
      warningBefore: "Это были не вы? ",
      actionLabel: "Откройте настройки безопасности",
      warningAfter: ", отмените там смену и задайте новый пароль.",
    },
  },
};

export function emailChangeLinkCopy(
  locale: AppRequestLocale,
  email: string,
): Omit<EmailChangeCopy["link"], "intro"> & {
  introHtml: string;
  introText: string;
} {
  const { intro, ...copy } = (COPY[locale] ?? COPY.en).link;
  return {
    ...copy,
    introHtml: applyAuthMailAddress(intro, email, "html"),
    introText: applyAuthMailAddress(intro, email, "text"),
  };
}

export function buildEmailChangeNotice(input: {
  locale: AppRequestLocale;
  newEmail: string;
  timeLabel: string;
  securityUrl: string;
  assetOrigin: string;
  greetingName?: string | null;
}): { subject: string; html: string; text: string } {
  const copy = (COPY[input.locale] ?? COPY.en).notice;
  return buildSecurityNoticeEmail({
    ...input,
    copy,
    facts: [
      { label: copy.emailLabel, value: input.newEmail },
      { label: copy.timeLabel, value: input.timeLabel },
    ],
    actionUrl: input.securityUrl,
  });
}
