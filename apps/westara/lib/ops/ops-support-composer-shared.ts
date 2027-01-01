/**
 * Composer gate for Hilfe & Kontakt.
 * A reply opens a confirm sheet. A note saves on the first click.
 */

export const OPS_SUPPORT_REPLY_PREVIEW_MAX = 240;

export type OpsSupportComposerIntent =
  | "confirm-reply"
  | "save-note"
  | "blocked";

/** What the composer form does. A reply never sends on this step. */
export function opsSupportComposerIntent(input: {
  mode: "reply" | "note";
  body: string;
  spam: boolean;
  pending: boolean;
}): OpsSupportComposerIntent {
  const text = input.body.trim();
  if (input.pending || text.length === 0) return "blocked";
  if (input.mode === "note") return "save-note";
  if (input.spam) return "blocked";
  return "confirm-reply";
}

/** Short body shown on the send sheet. Keeps line breaks. */
export function opsSupportReplyPreview(
  body: string,
  max: number = OPS_SUPPORT_REPLY_PREVIEW_MAX,
): string {
  const text = body.trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

export type OpsSupportReplyLocale = "en" | "de";

export type OpsSupportReplyTemplateId =
  | "need_details"
  | "import_csv"
  | "bank_sync"
  | "billing_refund"
  | "privacy_gdpr"
  | "self_host";

export type OpsSupportReplyTemplate = {
  id: OpsSupportReplyTemplateId;
  label: { en: string; de: string };
  body: { en: string; de: string };
};

export const OPS_SUPPORT_REPLY_TEMPLATES: readonly OpsSupportReplyTemplate[] = [
  {
    id: "need_details",
    label: { en: "Ask for details", de: "Rückfrage / Details" },
    body: {
      en: "Hi,\n\nThanks for reaching out. Could you share which screen you were on and the rough time this happened? If an error code or support reference appeared, please include it. No account numbers or IBANs needed.\n\nBest regards,\nWestara Support",
      de: "Guten Tag,\n\nvielen Dank für deine Nachricht. Kannst du kurz schreiben, auf welcher Seite das passiert ist und ungefähr wann? Falls ein Fehlercode oder eine Support-Referenz angezeigt wurde, sende sie gern mit. Bitte keine IBANs oder Kontonummern.\n\nMit freundlichen Grüßen\nWestara Support",
    },
  },
  {
    id: "import_csv",
    label: { en: "CSV / bank import", de: "CSV- / Bank-Import" },
    body: {
      en: "Hi,\n\nThanks for writing in about the import. Please check that the file is the original CSV or CAMT export from your bank/broker without re-saving in Excel (which can alter separators or dates). If it still fails, let us know the bank/broker name and the column headers only (no personal rows) and we will check the parser.\n\nBest regards,\nWestara Support",
      de: "Guten Tag,\n\nvielen Dank für deine Nachricht zum Import. Bitte prüfe kurz, ob die Datei der unveränderte Original-CSV- oder CAMT-Export deiner Bank/deines Brokers ist (ohne Zwischenspeichern in Excel, da sich dabei Trennzeichen oder Datumsformate ändern können). Falls es weiterhin hakt, nenne uns gern Bank/Broker und nur die Spaltenüberschriften (keine persönlichen Buchungen), dann prüfen wir den Parser.\n\nMit freundlichen Grüßen\nWestara Support",
    },
  },
  {
    id: "bank_sync",
    label: { en: "Bank import / broker sync", de: "Bank-Import / Broker-Sync" },
    body: {
      en: "Hi,\n\nThanks for reaching out. Bank connection (read-only) is coming soon. Until then, you can import your CSV or CAMT file under Accounts. If your eToro read-only key stopped syncing, reply with the error shown and we will check it.\n\nBest regards,\nWestara Support",
      de: "Guten Tag,\n\nvielen Dank für deine Nachricht. Bankanbindung (nur lesend): kommt bald. Bis dahin importierst du einfach deine CSV- oder CAMT-Datei unter „Konten“. Falls dein eToro-Leseschlüssel nicht mehr synchronisiert, schick uns gern die angezeigte Fehlermeldung, dann prüfen wir das.\n\nMit freundlichen Grüßen\nWestara Support",
    },
  },
  {
    id: "billing_refund",
    label: { en: "Billing / cancellation", de: "Tarif / Kündigung" },
    body: {
      en: "Hi,\n\nThanks for writing in. You can manage or cancel your subscription directly under Settings → Plan, or submit a formal cancellation/withdrawal via app.westara.io/cancel. If you already submitted a request and have a question about the end date or refund, we have it in review and will confirm once processed.\n\nBest regards,\nWestara Support",
      de: "Guten Tag,\n\nvielen Dank für deine Nachricht. Du kannst deinen Tarif direkt unter Einstellungen → Tarif verwalten oder über app.westara.io/kuendigen kündigen bzw. widerrufen. Falls du bereits eine Erklärung eingereicht hast und Fragen zum Enddatum oder zur Erstattung hast, prüfen wir den Vorgang und geben dir Bescheid, sobald er abgeschlossen ist.\n\nMit freundlichen Grüßen\nWestara Support",
    },
  },
  {
    id: "privacy_gdpr",
    label: { en: "GDPR / data export", de: "DSGVO / Datenexport" },
    body: {
      en: "Hi,\n\nThanks for your privacy request. You can export your complete household data at any time under Settings → Data & Privacy, or delete your account there directly. We have logged your request and will confirm completion within the statutory period.\n\nBest regards,\nWestara Support",
      de: "Guten Tag,\n\nvielen Dank für deine Datenschutz-Anfrage. Du kannst deine vollständigen Daten jederzeit unter Einstellungen → Daten & Datenschutz exportieren oder dein Konto dort direkt löschen. Wir haben deine Anfrage vermerkt und bestätigen dir den Abschluss fristgerecht.\n\nMit freundlichen Grüßen\nWestara Support",
    },
  },
  {
    id: "self_host",
    label: { en: "Self-hosting", de: "Self-Hosting" },
    body: {
      en: "Hi,\n\nThanks for your interest in self-hosting Westara. Today you can run it on your own server from source (technical setup). The ready-to-run Docker image is available. If you run into a specific error, reply with the log line and we will help you troubleshoot.\n\nBest regards,\nWestara Support",
      de: "Guten Tag,\n\nvielen Dank für dein Interesse am Self-Hosting von Westara. Heute kannst du Westara aus dem Quellcode (technisches Setup) auf deinem eigenen Server betreiben. Das einsatzbereite Docker-Image ist verfügbar. Falls beim Start ein konkreter Fehler auftritt, schick uns gern die betreffende Log-Zeile, dann helfen wir weiter.\n\nMit freundlichen Grüßen\nWestara Support",
    },
  },
] as const;

export function resolveOpsSupportReplyLocale(
  raw: string | null | undefined,
): OpsSupportReplyLocale {
  return raw?.trim().toLowerCase().startsWith("de") ? "de" : "en";
}

export function buildOpsSupportReplyTemplate(
  id: OpsSupportReplyTemplateId,
  locale: OpsSupportReplyLocale,
): string {
  const found = OPS_SUPPORT_REPLY_TEMPLATES.find((item) => item.id === id);
  return found ? found.body[locale] : "";
}
