/**
 * Household invite mail copy — one pack per app request locale.
 * Tokens: `{inviter}`, `{household}`, `{role}`. Callers escape values for HTML.
 * Role labels and the CTA reuse the invite screen wording in messages/*.json.
 */

import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

export type HouseholdInviteEmailRole = "admin" | "member" | "viewer";

export type HouseholdInviteEmailCopy = {
  /** `{household}` */
  subject: string;
  headline: string;
  /** `{inviter}` `{household}` `{role}` */
  intro: string;
  cta: string;
  /** First line under the button. HTML joins the two lines with a break. */
  expires: string;
  signup: string;
  roles: Record<HouseholdInviteEmailRole, string>;
};

const COPY: Record<AppRequestLocale, HouseholdInviteEmailCopy> = {
  en: {
    subject: "You're invited to {household} on Westara",
    headline: "You're invited",
    intro: "{inviter} invited you to join the {household} household as {role}.",
    cta: "Accept invitation",
    expires: "This link expires in 7 days.",
    signup: "New to Westara? Sign up with this email first.",
    roles: { admin: "Admin", member: "Member", viewer: "Viewer" },
  },
  de: {
    subject: "Einladung zu {household} bei Westara",
    headline: "Du bist eingeladen",
    intro:
      "{inviter} hat dich eingeladen, dem Haushalt {household} als {role} beizutreten.",
    cta: "Einladung annehmen",
    expires: "Dieser Link ist 7 Tage gültig.",
    signup:
      "Neu bei Westara? Registriere dich zuerst mit dieser E-Mail-Adresse.",
    roles: { admin: "Admin", member: "Mitglied", viewer: "Betrachter" },
  },
  es: {
    subject: "Invitación a {household} en Westara",
    headline: "Ha recibido una invitación",
    intro:
      "{inviter} le ha invitado a unirse al hogar {household} como {role}.",
    cta: "Aceptar invitación",
    expires: "Este enlace caduca en 7 días.",
    signup: "¿Aún no usa Westara? Regístrese antes con este correo.",
    roles: { admin: "Admin", member: "Miembro", viewer: "Solo consulta" },
  },
  fr: {
    subject: "Invitation à {household} sur Westara",
    headline: "Vous avez reçu une invitation",
    intro:
      "{inviter} vous invite à rejoindre le foyer {household} en tant que {role}.",
    cta: "Accepter l’invitation",
    expires: "Ce lien est valable 7 jours.",
    signup: "Vous découvrez Westara ? Inscrivez-vous d’abord avec cet e-mail.",
    roles: { admin: "Admin", member: "Membre", viewer: "Lecture seule" },
  },
  it: {
    subject: "Invito a {household} su Westara",
    headline: "Ha ricevuto un invito",
    intro:
      "{inviter} l’ha invitata a unirsi alla famiglia {household} come {role}.",
    cta: "Accetta invito",
    expires: "Questo link scade tra 7 giorni.",
    signup:
      "È la prima volta su Westara? Si registri prima con questo indirizzo e-mail.",
    roles: {
      admin: "Amministratore",
      member: "Membro",
      viewer: "Solo lettura",
    },
  },
  pt: {
    subject: "Convite para {household} na Westara",
    headline: "Recebeu um convite",
    intro:
      "{inviter} enviou-lhe um convite para se juntar ao agregado {household} como {role}.",
    cta: "Aceitar convite",
    expires: "Esta ligação expira em 7 dias.",
    signup: "Novo na Westara? Registe-se primeiro com este e-mail.",
    roles: { admin: "Admin", member: "Membro", viewer: "Só consulta" },
  },
  nl: {
    subject: "Uitnodiging voor {household} op Westara",
    headline: "U bent uitgenodigd",
    intro:
      "{inviter} heeft u uitgenodigd om als {role} lid te worden van het huishouden {household}.",
    cta: "Uitnodiging accepteren",
    expires: "Deze link is 7 dagen geldig.",
    signup: "Nieuw bij Westara? Registreer u eerst met dit e-mailadres.",
    roles: { admin: "Beheerder", member: "Lid", viewer: "Alleen bekijken" },
  },
  da: {
    subject: "Invitation til {household} på Westara",
    headline: "Du er inviteret",
    intro:
      "{inviter} har inviteret dig til at deltage i husstanden {household} som {role}.",
    cta: "Acceptér invitation",
    expires: "Dette link er gyldigt i 7 dage.",
    signup: "Ny hos Westara? Opret dig først med denne e-mail.",
    roles: { admin: "Admin", member: "Medlem", viewer: "Kun visning" },
  },
  pl: {
    subject: "Zaproszenie do {household} w Westara",
    headline: "Masz zaproszenie",
    intro:
      "{inviter} zaprasza Cię do dołączenia do gospodarstwa {household} jako {role}.",
    cta: "Przyjmij zaproszenie",
    expires: "Ten link jest ważny 7 dni.",
    signup:
      "Pierwszy raz w Westara? Najpierw zarejestruj się tym adresem e-mail.",
    roles: { admin: "Admin", member: "Członek", viewer: "Tylko podgląd" },
  },
  el: {
    subject: "Πρόσκληση στο {household} στη Westara",
    headline: "Έχετε πρόσκληση",
    intro:
      "Ο/Η {inviter} σας προσκάλεσε να γίνετε μέλος του νοικοκυριού {household} ως {role}.",
    cta: "Αποδοχή πρόσκλησης",
    expires: "Αυτός ο σύνδεσμος ισχύει 7 ημέρες.",
    signup: "Πρώτη φορά στη Westara; Εγγραφείτε πρώτα με αυτό το e-mail.",
    roles: { admin: "Διαχειριστής", member: "Μέλος", viewer: "Μόνο προβολή" },
  },
  ru: {
    subject: "Приглашение в «{household}» в Westara",
    headline: "Вас приглашают",
    intro:
      "{inviter} приглашает вас присоединиться к дому «{household}» с ролью «{role}».",
    cta: "Принять приглашение",
    expires: "Ссылка действует 7 дней.",
    signup: "Впервые в Westara? Сначала зарегистрируйтесь с этой почтой.",
    roles: { admin: "Админ", member: "Участник", viewer: "Только просмотр" },
  },
};

export const HOUSEHOLD_INVITE_EMAIL_COPY = COPY;

export function householdInviteEmailCopy(
  locale: AppRequestLocale,
): HouseholdInviteEmailCopy {
  return COPY[locale] ?? COPY.en;
}

/** Localized role name for an invite mail. */
export function householdInviteRoleLabel(
  locale: AppRequestLocale,
  role: HouseholdInviteEmailRole,
): string {
  return householdInviteEmailCopy(locale).roles[role];
}
