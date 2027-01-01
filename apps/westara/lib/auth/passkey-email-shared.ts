/**
 * Security-only mail when a passkey is added or removed. No marketing footer.
 * Wording is a draft until Legal and native speakers have read it.
 */

import { buildSecurityNoticeEmail } from "@/lib/auth/captain-session-email-shared";
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

export type PasskeyMailKind = "added" | "removed";

type PasskeyMailCopy = {
  added: { subject: string; headline: string; intro: string };
  removed: { subject: string; headline: string; intro: string };
  nameLabel: string;
  timeLabel: string;
  calm: string;
  warningBefore: string;
  actionLabel: string;
  warningAfter: string;
};

const COPY: Record<AppRequestLocale, PasskeyMailCopy> = {
  en: {
    added: {
      subject: "Passkey added to your Westara account",
      headline: "Passkey added",
      intro: "This passkey can now sign in to your account.",
    },
    removed: {
      subject: "Passkey removed from your Westara account",
      headline: "Passkey removed",
      intro: "This passkey can no longer sign in to your account.",
    },
    nameLabel: "Passkey",
    timeLabel: "Time",
    calm: "If this was you, no action is needed.",
    warningBefore: "Was this not you? ",
    actionLabel: "Open security settings",
    warningAfter:
      ", remove passkeys you do not know and sign out all other devices.",
  },
  de: {
    added: {
      subject: "Passkey zu deinem Westara-Konto hinzugefügt",
      headline: "Passkey hinzugefügt",
      intro:
        "Mit diesem Passkey kann man sich jetzt bei deinem Konto anmelden.",
    },
    removed: {
      subject: "Passkey aus deinem Westara-Konto entfernt",
      headline: "Passkey entfernt",
      intro:
        "Mit diesem Passkey kann man sich nicht mehr bei deinem Konto anmelden.",
    },
    nameLabel: "Passkey",
    timeLabel: "Zeit",
    calm: "Wenn du das warst, musst du nichts tun.",
    warningBefore: "Warst du das nicht? ",
    actionLabel: "Sicherheitseinstellungen öffnen",
    warningAfter:
      ", unbekannte Passkeys entfernen und alle anderen Geräte abmelden.",
  },
  es: {
    added: {
      subject: "Passkey añadida a su cuenta de Westara",
      headline: "Passkey añadida",
      intro: "Esta passkey ya permite iniciar sesión en su cuenta.",
    },
    removed: {
      subject: "Passkey eliminada de su cuenta de Westara",
      headline: "Passkey eliminada",
      intro: "Esta passkey ya no permite iniciar sesión en su cuenta.",
    },
    nameLabel: "Passkey",
    timeLabel: "Hora",
    calm: "Si ha sido usted, no tiene que hacer nada.",
    warningBefore: "¿No ha sido usted? ",
    actionLabel: "Abrir los ajustes de seguridad",
    warningAfter:
      ", elimine las passkeys que no reconozca y cierre la sesión en todos los demás dispositivos.",
  },
  fr: {
    added: {
      subject: "Passkey ajoutée à votre compte Westara",
      headline: "Passkey ajoutée",
      intro: "Cette passkey permet désormais de se connecter à votre compte.",
    },
    removed: {
      subject: "Passkey supprimée de votre compte Westara",
      headline: "Passkey supprimée",
      intro: "Cette passkey ne permet plus de se connecter à votre compte.",
    },
    nameLabel: "Passkey",
    timeLabel: "Heure",
    calm: "Si c’était vous, vous n’avez rien à faire.",
    warningBefore: "Ce n’était pas vous ? ",
    actionLabel: "Ouvrir les réglages de sécurité",
    warningAfter:
      ", supprimez les passkeys inconnues et déconnectez tous les autres appareils.",
  },
  it: {
    added: {
      subject: "Passkey aggiunta al Suo account Westara",
      headline: "Passkey aggiunta",
      intro: "Con questa passkey ora si può accedere al Suo account.",
    },
    removed: {
      subject: "Passkey rimossa dal Suo account Westara",
      headline: "Passkey rimossa",
      intro: "Con questa passkey non si può più accedere al Suo account.",
    },
    nameLabel: "Passkey",
    timeLabel: "Ora",
    calm: "Se è stato Lei, non deve fare nulla.",
    warningBefore: "Non è stato Lei? ",
    actionLabel: "Apra le impostazioni di sicurezza",
    warningAfter:
      ", rimuova le passkey che non riconosce e disconnetta tutti gli altri dispositivi.",
  },
  pt: {
    added: {
      subject: "Passkey adicionada à sua conta Westara",
      headline: "Passkey adicionada",
      intro: "Esta passkey já permite iniciar sessão na sua conta.",
    },
    removed: {
      subject: "Passkey removida da sua conta Westara",
      headline: "Passkey removida",
      intro: "Esta passkey já não permite iniciar sessão na sua conta.",
    },
    nameLabel: "Passkey",
    timeLabel: "Hora",
    calm: "Se foi você, não precisa de fazer nada.",
    warningBefore: "Não foi você? ",
    actionLabel: "Abrir as definições de segurança",
    warningAfter:
      ", remova as passkeys que não reconhece e termine a sessão em todos os outros dispositivos.",
  },
  nl: {
    added: {
      subject: "Passkey toegevoegd aan uw Westara-account",
      headline: "Passkey toegevoegd",
      intro: "Met deze passkey kan nu worden aangemeld bij uw account.",
    },
    removed: {
      subject: "Passkey verwijderd uit uw Westara-account",
      headline: "Passkey verwijderd",
      intro: "Met deze passkey kan niet meer worden aangemeld bij uw account.",
    },
    nameLabel: "Passkey",
    timeLabel: "Tijd",
    calm: "Als u dit was, hoeft u niets te doen.",
    warningBefore: "Was u dit niet? ",
    actionLabel: "Beveiligingsinstellingen openen",
    warningAfter:
      ", onbekende passkeys verwijderen en alle andere apparaten afmelden.",
  },
  da: {
    added: {
      subject: "Adgangsnøgle føjet til din Westara-konto",
      headline: "Adgangsnøgle tilføjet",
      intro: "Denne adgangsnøgle kan nu logge ind på din konto.",
    },
    removed: {
      subject: "Adgangsnøgle fjernet fra din Westara-konto",
      headline: "Adgangsnøgle fjernet",
      intro: "Denne adgangsnøgle kan ikke længere logge ind på din konto.",
    },
    nameLabel: "Adgangsnøgle",
    timeLabel: "Tid",
    calm: "Hvis det var dig, behøver du ikke gøre noget.",
    warningBefore: "Var det ikke dig? ",
    actionLabel: "Åbn sikkerhedsindstillinger",
    warningAfter:
      ", fjern adgangsnøgler, du ikke kender, og log ud på alle andre enheder.",
  },
  pl: {
    added: {
      subject: "Dodano klucz dostępu do Twojego konta Westara",
      headline: "Dodano klucz dostępu",
      intro: "Tym kluczem dostępu można teraz zalogować się na Twoje konto.",
    },
    removed: {
      subject: "Usunięto klucz dostępu z Twojego konta Westara",
      headline: "Usunięto klucz dostępu",
      intro: "Tym kluczem dostępu nie można już zalogować się na Twoje konto.",
    },
    nameLabel: "Klucz dostępu",
    timeLabel: "Czas",
    calm: "Jeśli to Twoja zmiana, nic nie musisz robić.",
    warningBefore: "To nie Ty? ",
    actionLabel: "Otwórz ustawienia bezpieczeństwa",
    warningAfter:
      ", usuń nieznane klucze dostępu i wyloguj wszystkie inne urządzenia.",
  },
  el: {
    added: {
      subject: "Προστέθηκε κλειδί πρόσβασης στον λογαριασμό σας στη Westara",
      headline: "Προστέθηκε κλειδί πρόσβασης",
      intro:
        "Με αυτό το κλειδί πρόσβασης μπορεί πλέον να γίνει σύνδεση στον λογαριασμό σας.",
    },
    removed: {
      subject: "Αφαιρέθηκε κλειδί πρόσβασης από τον λογαριασμό σας στη Westara",
      headline: "Αφαιρέθηκε κλειδί πρόσβασης",
      intro:
        "Με αυτό το κλειδί πρόσβασης δεν μπορεί πλέον να γίνει σύνδεση στον λογαριασμό σας.",
    },
    nameLabel: "Κλειδί πρόσβασης",
    timeLabel: "Ώρα",
    calm: "Αν ήσασταν εσείς, δεν χρειάζεται να κάνετε κάτι.",
    warningBefore: "Δεν ήσασταν εσείς; ",
    actionLabel: "Ανοίξτε τις ρυθμίσεις ασφαλείας",
    warningAfter:
      ", αφαιρέστε τα κλειδιά πρόσβασης που δεν γνωρίζετε και αποσυνδέστε όλες τις άλλες συσκευές.",
  },
  ru: {
    added: {
      subject: "В ваш аккаунт Westara добавлен ключ доступа",
      headline: "Ключ доступа добавлен",
      intro: "С этим ключом доступа теперь можно войти в ваш аккаунт.",
    },
    removed: {
      subject: "Из вашего аккаунта Westara удалён ключ доступа",
      headline: "Ключ доступа удалён",
      intro: "С этим ключом доступа больше нельзя войти в ваш аккаунт.",
    },
    nameLabel: "Ключ доступа",
    timeLabel: "Время",
    calm: "Если это были вы, ничего делать не нужно.",
    warningBefore: "Это были не вы? ",
    actionLabel: "Откройте настройки безопасности",
    warningAfter:
      ", удалите незнакомые ключи доступа и завершите сеансы на всех других устройствах.",
  },
};

export function buildPasskeyEmail(input: {
  kind: PasskeyMailKind;
  locale: AppRequestLocale;
  passkeyName: string;
  timeLabel: string;
  securityUrl: string;
  assetOrigin: string;
  greetingName?: string | null;
}): { subject: string; html: string; text: string } {
  const copy = COPY[input.locale] ?? COPY.en;
  return buildSecurityNoticeEmail({
    ...input,
    copy: { ...copy, ...copy[input.kind] },
    facts: [
      { label: copy.nameLabel, value: input.passkeyName },
      { label: copy.timeLabel, value: input.timeLabel },
    ],
    actionUrl: input.securityUrl,
  });
}
