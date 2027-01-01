/**
 * Security-only mail for a new device/country, and the frame for the other
 * security notices (`passkey-email-shared.ts`, `email-change-email-shared.ts`).
 * No marketing footer, no upgrade line. German uses "du".
 */

import {
  buildWestaraEmailDocumentHtml,
  buildWestaraEmailHeadlineHtml,
  buildWestaraEmailParagraphHtml,
  WESTARA_EMAIL_LAYOUT,
} from "@captain/brand-shared";

import { authEmailGreeting } from "@/lib/auth/auth-email-copy-shared";
import { formatSessionPlace } from "@/lib/auth/captain-session-shared";
import { isValidIanaTimezone } from "@/lib/captain/profile/timezone-shared";
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";
import { CAPTAIN_LOCALES, type CaptainLocale } from "@/lib/i18n/config";

export const NEW_SIGN_IN_EMAIL_LOCALES: readonly CaptainLocale[] =
  CAPTAIN_LOCALES;

type SecurityMailCopy = {
  subject: string;
  headline: string;
  calm: string;
  deviceLabel: string;
  placeLabel: string;
  timeLabel: string;
  unknownPlace: string;
  warningBefore: string;
  actionLabel: string;
  warningAfter: string;
};

const NEW_SIGN_IN: Record<CaptainLocale, SecurityMailCopy> = {
  de: {
    subject: "Neue Anmeldung bei deinem Westara-Konto",
    headline: "Neue Anmeldung",
    calm: "Wenn du das warst, musst du nichts tun.",
    deviceLabel: "Gerät",
    placeLabel: "Ungefährer Ort",
    timeLabel: "Zeit",
    unknownPlace: "Unbekannter Ort",
    warningBefore: "Warst du das nicht? ",
    actionLabel: "Aktive Sitzungen öffnen",
    warningAfter: " und ändere dein Passwort.",
  },
  en: {
    subject: "New sign-in to your Westara account",
    headline: "New sign-in",
    calm: "If this was you, no action is needed.",
    deviceLabel: "Device",
    placeLabel: "Approximate location",
    timeLabel: "Time",
    unknownPlace: "Unknown location",
    warningBefore: "Was this not you? ",
    actionLabel: "Open active sessions",
    warningAfter: " and change your password.",
  },
  da: {
    subject: "Nyt login på din Westara-konto",
    headline: "Nyt login",
    calm: "Hvis det var dig, behøver du ikke gøre noget.",
    deviceLabel: "Enhed",
    placeLabel: "Omtrentligt sted",
    timeLabel: "Tid",
    unknownPlace: "Ukendt sted",
    warningBefore: "Var det ikke dig? ",
    actionLabel: "Åbn aktive sessioner",
    warningAfter: " og skift din adgangskode.",
  },
  el: {
    subject: "Νέα σύνδεση στον λογαριασμό σας στη Westara",
    headline: "Νέα σύνδεση",
    calm: "Αν ήσασταν εσείς, δεν χρειάζεται να κάνετε κάτι.",
    deviceLabel: "Συσκευή",
    placeLabel: "Κατά προσέγγιση τοποθεσία",
    timeLabel: "Ώρα",
    unknownPlace: "Άγνωστη τοποθεσία",
    warningBefore: "Δεν ήσασταν εσείς; ",
    actionLabel: "Άνοιγμα ενεργών συνεδριών",
    warningAfter: " και αλλάξτε τον κωδικό σας.",
  },
  es: {
    subject: "Nuevo inicio de sesión en su cuenta de Westara",
    headline: "Nuevo inicio de sesión",
    calm: "Si ha sido usted, no tiene que hacer nada.",
    deviceLabel: "Dispositivo",
    placeLabel: "Ubicación aproximada",
    timeLabel: "Hora",
    unknownPlace: "Ubicación desconocida",
    warningBefore: "¿No ha sido usted? ",
    actionLabel: "Abrir sesiones activas",
    warningAfter: " y cambie su contraseña.",
  },
  fr: {
    subject: "Nouvelle connexion à votre compte Westara",
    headline: "Nouvelle connexion",
    calm: "Si c’était vous, vous n’avez rien à faire.",
    deviceLabel: "Appareil",
    placeLabel: "Lieu approximatif",
    timeLabel: "Heure",
    unknownPlace: "Lieu inconnu",
    warningBefore: "Ce n’était pas vous ? ",
    actionLabel: "Ouvrir les sessions actives",
    warningAfter: " et changez votre mot de passe.",
  },
  it: {
    subject: "Nuovo accesso al Suo account Westara",
    headline: "Nuovo accesso",
    calm: "Se è stato lei, non deve fare nulla.",
    deviceLabel: "Dispositivo",
    placeLabel: "Posizione approssimativa",
    timeLabel: "Ora",
    unknownPlace: "Posizione sconosciuta",
    warningBefore: "Non è stato lei? ",
    actionLabel: "Apri le sessioni attive",
    warningAfter: " e cambi la password.",
  },
  nl: {
    subject: "Nieuwe aanmelding bij uw Westara-account",
    headline: "Nieuwe aanmelding",
    calm: "Als u dit was, hoeft u niets te doen.",
    deviceLabel: "Apparaat",
    placeLabel: "Globale locatie",
    timeLabel: "Tijd",
    unknownPlace: "Onbekende locatie",
    warningBefore: "Was u dit niet? ",
    actionLabel: "Actieve sessies openen",
    warningAfter: " en wijzig uw wachtwoord.",
  },
  pl: {
    subject: "Nowe logowanie na Twoje konto Westara",
    headline: "Nowe logowanie",
    calm: "Jeśli to byłeś Ty, nic nie musisz robić.",
    deviceLabel: "Urządzenie",
    placeLabel: "Przybliżona lokalizacja",
    timeLabel: "Czas",
    unknownPlace: "Nieznane miejsce",
    warningBefore: "To nie Ty? ",
    actionLabel: "Otwórz aktywne sesje",
    warningAfter: " i zmień hasło.",
  },
  pt: {
    subject: "Novo início de sessão na sua conta Westara",
    headline: "Novo início de sessão",
    calm: "Se foi você, não precisa de fazer nada.",
    deviceLabel: "Dispositivo",
    placeLabel: "Local aproximado",
    timeLabel: "Hora",
    unknownPlace: "Local desconhecido",
    warningBefore: "Não foi você? ",
    actionLabel: "Abrir sessões ativas",
    warningAfter: " e altere a sua palavra-passe.",
  },
  ru: {
    subject: "Новый вход в ваш аккаунт Westara",
    headline: "Новый вход",
    calm: "Если это были вы, ничего делать не нужно.",
    deviceLabel: "Устройство",
    placeLabel: "Примерное место",
    timeLabel: "Время",
    unknownPlace: "Неизвестное место",
    warningBefore: "Это были не вы? ",
    actionLabel: "Открыть активные сеансы",
    warningAfter: " и смените пароль.",
  },
};

export function escapeSessionEmailHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function localeCopy<T>(pack: Record<CaptainLocale, T>, locale: string): T {
  if (locale in pack) return pack[locale as CaptainLocale];
  return pack.en;
}

export function newSignInEmailCopy(locale: AppRequestLocale): SecurityMailCopy {
  return localeCopy(NEW_SIGN_IN, locale);
}

export function formatSessionEmailTime(
  date: Date,
  locale: string,
  timeZone?: string | null,
): string {
  const zone =
    timeZone && isValidIanaTimezone(timeZone) ? timeZone.trim() : "UTC";
  const clock = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: zone,
  }).format(date);
  // dateStyle rejects timeZoneName on this Node ICU. Read the short name alone.
  const zoneName = new Intl.DateTimeFormat(locale, {
    timeZone: zone,
    timeZoneName: "short",
  })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName")?.value;
  return zoneName ? `${clock} ${zoneName}` : clock;
}

export function securityMailFactRowsHtml(
  rows: readonly { label: string; value: string }[],
): string {
  const rendered = rows
    .map((row, index) => {
      const border =
        index === rows.length - 1
          ? "none"
          : `1px solid ${WESTARA_EMAIL_LAYOUT.hairline}`;
      return `<tr>
    <td class="wst-row" style="padding:8px 0;border-bottom:${border};font-family:${WESTARA_EMAIL_LAYOUT.fontFamily};font-size:15px;line-height:1.45;color:${WESTARA_EMAIL_LAYOUT.ink};">
      <span style="font-weight:600;">${escapeSessionEmailHtml(row.label)}</span>: ${escapeSessionEmailHtml(row.value)}
    </td>
  </tr>`;
    })
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:4px 0 12px 0;">${rendered}</table>`;
}

export function securityMailLinkHtml(href: string, label: string): string {
  return `<a href="${escapeSessionEmailHtml(href)}" target="_blank" style="color:${WESTARA_EMAIL_LAYOUT.link};font-weight:600;text-decoration:underline;">${escapeSessionEmailHtml(label)}</a>`;
}

type SecurityNoticeCopy = {
  subject: string;
  headline: string;
  intro: string;
  calm: string;
  warningBefore: string;
  actionLabel: string;
  warningAfter: string;
};

/** What changed, when, and what to do if it was somebody else. */
export function buildSecurityNoticeEmail(input: {
  locale: AppRequestLocale;
  copy: SecurityNoticeCopy;
  facts: readonly { label: string; value: string }[];
  actionUrl: string;
  assetOrigin: string;
  greetingName?: string | null;
}): { subject: string; html: string; text: string } {
  const { copy, facts } = input;
  const greeting = input.greetingName
    ? authEmailGreeting(input.locale, input.greetingName)
    : "";
  const paragraph = (text: string) =>
    buildWestaraEmailParagraphHtml(escapeSessionEmailHtml(text), "body");
  const warningHtml = `${escapeSessionEmailHtml(copy.warningBefore)}${securityMailLinkHtml(input.actionUrl, copy.actionLabel)}${escapeSessionEmailHtml(copy.warningAfter)}`;
  return {
    subject: copy.subject,
    html: buildWestaraEmailDocumentHtml({
      assetOrigin: input.assetOrigin,
      align: "left",
      preheader: copy.intro,
      bodyHtml: [
        buildWestaraEmailHeadlineHtml(copy.headline),
        greeting ? paragraph(greeting) : "",
        paragraph(copy.intro),
        securityMailFactRowsHtml(facts),
        paragraph(copy.calm),
        buildWestaraEmailParagraphHtml(warningHtml, "body"),
      ].join(""),
    }),
    text: [
      ...(greeting ? [greeting, ""] : []),
      copy.intro,
      "",
      ...facts.map((row) => `${row.label}: ${row.value}`),
      "",
      copy.calm,
      `${copy.warningBefore}${copy.actionLabel}${copy.warningAfter}`,
      input.actionUrl,
    ].join("\n"),
  };
}

export function buildNewSignInEmail(input: {
  locale: AppRequestLocale;
  deviceLabel: string;
  city: string | null;
  country: string | null;
  timeLabel: string;
  sessionsUrl: string;
  assetOrigin: string;
  greetingName?: string | null;
}): { subject: string; html: string; text: string } {
  const copy = newSignInEmailCopy(input.locale);
  const place = formatSessionPlace({
    city: input.city,
    country: input.country,
    unknownLabel: copy.unknownPlace,
  });
  const device = input.deviceLabel.trim() || "Unknown device";
  const greeting = input.greetingName
    ? authEmailGreeting(input.locale, input.greetingName)
    : "";
  const facts = [
    { label: copy.deviceLabel, value: device },
    { label: copy.placeLabel, value: place },
    { label: copy.timeLabel, value: input.timeLabel },
  ];
  const warningText = `${copy.warningBefore}${copy.actionLabel}${copy.warningAfter}`;
  const warningHtml = `${escapeSessionEmailHtml(copy.warningBefore)}${securityMailLinkHtml(input.sessionsUrl, copy.actionLabel)}${escapeSessionEmailHtml(copy.warningAfter)}`;
  const greetingHtml = greeting
    ? buildWestaraEmailParagraphHtml(escapeSessionEmailHtml(greeting), "body")
    : "";
  const textLines = [
    ...(greeting ? [greeting, ""] : []),
    copy.calm,
    "",
    ...facts.map((row) => `${row.label}: ${row.value}`),
    "",
    warningText,
    `${copy.actionLabel}: ${input.sessionsUrl}`,
  ];
  return {
    subject: copy.subject,
    html: buildWestaraEmailDocumentHtml({
      assetOrigin: input.assetOrigin,
      align: "left",
      preheader: copy.calm,
      bodyHtml: `${buildWestaraEmailHeadlineHtml(copy.headline)}${greetingHtml}${buildWestaraEmailParagraphHtml(escapeSessionEmailHtml(copy.calm), "body")}${securityMailFactRowsHtml(facts)}${buildWestaraEmailParagraphHtml(warningHtml, "body")}`,
    }),
    text: textLines.join("\n"),
  };
}

/** All security-mail strings, for the no-marketing assertion. */
export function captainSecurityEmailCopyText(): string {
  const chunks: string[] = [];
  for (const locale of CAPTAIN_LOCALES) {
    chunks.push(JSON.stringify(NEW_SIGN_IN[locale]));
  }
  return chunks.join("\n");
}
