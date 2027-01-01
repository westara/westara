import "server-only";

import { createHash } from "node:crypto";
import { strToU8, zipSync } from "fflate";

export const DATA_EXPORT_SCHEMA_VERSION = 1;

const CSV_SECTIONS = [
  "budgetTransactions",
  "transactions",
  "budgetEntries",
] as const;

const MANIFEST_ONLY = new Set(["exportedAt", "userId"]);

const SECTION_LABELS: Record<string, { de: string; en: string }> = {
  account: { de: "Konto: Name und E-Mail", en: "Account: name and email" },
  profile: {
    de: "Profil: Währung, Zeitzone, Onboarding",
    en: "Profile: currency, timezone, onboarding",
  },
  settings: {
    de: "Einstellungen. Schlüssel nur als Ende …abcd",
    en: "Settings. Keys only as a tail …abcd",
  },
  notificationPrefs: {
    de: "E-Mail- und Hinweis-Einstellungen",
    en: "Email and notice preferences",
  },
  accounts: { de: "Depots und Konten", en: "Portfolios and accounts" },
  holdings: { de: "Positionen", en: "Holdings" },
  statementSleeves: { de: "Fonds-Strategien", en: "Fonds strategies" },
  statementMarks: { de: "Fonds-Berichte", en: "Fonds reports" },
  transactions: { de: "Trades und Depotumsätze", en: "Trades" },
  closedPositionsLegacy: {
    de: "Ältere geschlossene Positionen",
    en: "Older closed positions",
  },
  dividendsLegacy: { de: "Ältere Dividenden", en: "Older dividends" },
  budgetEntries: { de: "Budget", en: "Budget" },
  budgetTransactions: { de: "Buchungen", en: "Bookings" },
  budgetRules: { de: "Budget-Regeln", en: "Budget rules" },
  aumSnapshots: { de: "Vermögens-Snapshots", en: "Wealth snapshots" },
  yearEndAum: { de: "Jahresend-Stände", en: "Year-end balances" },
  alerts: { de: "Hinweise", en: "Alerts" },
  watchlist: { de: "Watchlist", en: "Watchlist" },
  importJobs: {
    de: "Importe: Status und Zähler",
    en: "Imports: status and counts",
  },
  aiConversations: {
    de: "Gespräche. Die Systemvorgabe ist nicht enthalten",
    en: "Conversations. The system prompt is not included",
  },
  momentumSignals: { de: "Momentum-Signale", en: "Momentum signals" },
  auditLog: { de: "Aktivitätsprotokoll", en: "Activity log" },
  budgetReceiptMatches: { de: "Beleg-Zuordnungen", en: "Receipt matches" },
  budgetReceiptLines: { de: "Belegzeilen", en: "Receipt lines" },
  householdContracts: { de: "Verträge", en: "Contracts" },
  accountStatements: { de: "Kontoauszüge", en: "Statements" },
  bankAisConnections: {
    de: "Bankverbindung ohne Zugangsdaten",
    en: "Bank connection without sign-in secrets",
  },
  etoroConnectConnections: {
    de: "eToro-Verbindung ohne Schlüssel",
    en: "eToro connection without keys",
  },
  wealthapiConnectConnections: {
    de: "WealthAPI-Verbindung ohne Schlüssel",
    en: "WealthAPI connection without keys",
  },
  ibkrConnectConnections: {
    de: "IBKR-Verbindung ohne Schlüssel",
    en: "IBKR connection without keys",
  },
  btcWatchConnections: {
    de: "Bitcoin-Watch ohne erweiterten Schlüssel",
    en: "Bitcoin watch without the extended key",
  },
  emailConsent: {
    de: "Einwilligungen mit Zeitpunkten",
    en: "Consent records with timestamps",
  },
  userFeedback: { de: "Rückmeldungen an Westara", en: "Messages to Westara" },
  signupAttribution: {
    de: "Angaben bei der Registrierung",
    en: "Details from registration",
  },
  sessions: {
    de: "Anmeldungen: Gerät, Ort, Zeiten. Keine IP",
    en: "Sign-ins: device, place, times. No IP",
  },
  households: { de: "Haushalt", en: "Household" },
  householdMembers: {
    de: "Eigene Haushalts-Mitgliedschaft",
    en: "Your household membership",
  },
  householdInvites: {
    de: "Einladungen des Haushalts",
    en: "Household invites",
  },
  householdBilling: {
    de: "Tarif und gespeicherte Stripe- und BTCPay-IDs",
    en: "Plan and stored Stripe and BTCPay ids",
  },
  householdEntitlementOverrides: {
    de: "Tarif-Ausnahmen",
    en: "Plan exceptions",
  },
  billingDonationEvents: {
    de: "Eigene Zahlungsereignisse und Stripe-IDs",
    en: "Your payment events and Stripe ids",
  },
  billingBtcpayInvoices: {
    de: "Eigene BTCPay-Rechnungen",
    en: "Your BTCPay invoices",
  },
  userInstruments: { de: "Eigene Instrumente", en: "Your instruments" },
  etoroConnectCashAccounts: {
    de: "eToro-Geldkonten",
    en: "eToro cash accounts",
  },
  wealthapiConnectCashAccounts: {
    de: "WealthAPI-Geldkonten",
    en: "WealthAPI cash accounts",
  },
  ibkrConnectCashAccounts: { de: "IBKR-Geldkonten", en: "IBKR cash accounts" },
  watchlistStockScans: { de: "Watchlist-Prüfungen", en: "Watchlist scans" },
  overviewInsightStates: {
    de: "Status der Übersichts-Hinweise",
    en: "Overview notice state",
  },
  aiInsightsCache: { de: "Gespeicherte Hinweise", en: "Stored notices" },
  helpArticleVotes: { de: "Bewertungen in Hilfe", en: "Help votes" },
  whatsNewDismissals: {
    de: "Geschlossene Neuigkeiten",
    en: "Closed what's new notes",
  },
  whatsNewVotes: {
    de: "Bewertungen zu Neuigkeiten",
    en: "What's new votes",
  },
  aisImportWipeBatches: {
    de: "Entfernte Bankzeilen der letzten 30 Tage",
    en: "Removed bank rows from the last 30 days",
  },
  accountMergeBatches: {
    de: "Zusammengeführte Konten (30 Tage rückgängig machbar)",
    en: "Merged accounts (undo possible for 30 days)",
  },
  securityMailSends: {
    de: "Gesendete Sicherheits-E-Mails",
    en: "Security emails sent",
  },
  twoFactor: {
    de: "Zwei-Faktor an oder aus, ohne Geheimnis",
    en: "Two-factor on or off, without the secret",
  },
  passkeys: {
    de: "Passkeys: Name und Daten, ohne Schlüssel",
    en: "Passkeys: name and dates, without the keys",
  },
};

const CSV_LABELS: Record<
  (typeof CSV_SECTIONS)[number],
  { de: string; en: string }
> = {
  budgetTransactions: { de: "Buchungen", en: "Bookings" },
  transactions: { de: "Trades", en: "Trades" },
  budgetEntries: { de: "Budget", en: "Budget" },
};

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Full hex commit from the build, or null. Never invented. */
export function exportAppSha(value: string | null | undefined): string | null {
  const trimmed = value?.trim().toLowerCase() ?? "";
  if (!/^[0-9a-f]{7,64}$/.test(trimmed)) return null;
  return trimmed;
}

function csvCell(value: unknown): string {
  if (value == null) return "";
  let text: string;
  if (value instanceof Date) text = value.toISOString();
  else if (typeof value === "string") text = value;
  else if (typeof value === "number" || typeof value === "boolean") {
    text = String(value);
  } else text = JSON.stringify(value);
  const safe =
    /^[=+\-@\t\r]/.test(text) && !/^[-+][\d.,\s]*$/.test(text)
      ? `'${text}`
      : text;
  if (/[",\n\r]/.test(safe)) return `"${safe.replaceAll('"', '""')}"`;
  return safe;
}

export function rowsToExportCsv(rows: readonly unknown[]): string {
  const records = rows.filter(
    (row): row is Record<string, unknown> =>
      !!row && typeof row === "object" && !Array.isArray(row),
  );
  const keys = [...new Set(records.flatMap((row) => Object.keys(row)))].sort();
  if (keys.length === 0) return "";
  const lines = [keys.join(",")];
  for (const row of records) {
    lines.push(keys.map((key) => csvCell(row[key])).join(","));
  }
  return `${lines.join("\n")}\n`;
}

function sectionCount(value: unknown): number {
  if (Array.isArray(value)) return value.length;
  if (value && typeof value === "object") return 1;
  if (value == null) return 0;
  return 1;
}

function label(key: string, lang: "de" | "en"): string {
  return SECTION_LABELS[key]?.[lang] ?? key;
}

function readme(lang: "de" | "en", sectionKeys: readonly string[]): string {
  const files = sectionKeys
    .map((key) => `- ${key}.json: ${label(key, lang)}`)
    .join("\n");
  const sameRows = lang === "de" ? "Dieselben Zeilen wie" : "The same rows as";
  const csv = CSV_SECTIONS.map(
    (key) => `- ${key}.csv: ${CSV_LABELS[key][lang]}. ${sameRows} ${key}.json`,
  ).join("\n");
  if (lang === "de") {
    return [
      "# Datenexport (DSGVO)",
      "",
      "Diese ZIP-Datei ist eine Kopie deiner Westara-Daten. Der Zeitpunkt steht in manifest.json.",
      "",
      "manifest.json enthält die Schema-Version, den Zeitpunkt, den App-Commit (wenn der Build einen hat), die Zeilenzahl je Abschnitt und die SHA-256 jeder anderen Datei.",
      "",
      "Jede JSON-Datei ist ein Abschnitt, kompakt ohne Einzug.",
      "",
      files,
      "",
      "Diese CSV-Dateien liegen zusätzlich bei:",
      "",
      csv,
      "",
      "Passwörter, Zugangsdaten, Sitzungs-Tokens und Schlüssel sind nicht enthalten.",
      "",
      "Zum Betrieb nutzt Westara unter anderem Resend, Zoho, Stripe, Sentry und den Bankanbieter deiner Verbindung.",
      "",
      "Kontakt: legal@westara.io",
      "Datenschutz: https://www.westara.io/privacy",
      "",
    ].join("\n");
  }
  return [
    "# Data export (GDPR)",
    "",
    "This ZIP file is a copy of your Westara data. The time is in manifest.json.",
    "",
    "manifest.json holds the schema version, the time, the app commit (when the build has one), the row count of each section, and the SHA-256 of every other file.",
    "",
    "Each JSON file is one section, compact, with no indent.",
    "",
    files,
    "",
    "These CSV files are included as well:",
    "",
    csv,
    "",
    "Passwords, sign-in secrets, session tokens, and keys are not included.",
    "",
    "To run the service, Westara uses Resend, Zoho, Stripe, Sentry, and the bank provider of your connection.",
    "",
    "Contact: legal@westara.io",
    "Privacy: https://www.westara.io/privacy",
    "",
  ].join("\n");
}

export type DataExportManifest = {
  schemaVersion: typeof DATA_EXPORT_SCHEMA_VERSION;
  exportedAt: string;
  userId: string | null;
  appSha: string | null;
  sections: Record<string, number>;
  files: Record<string, { sha256: string; bytes: number }>;
};

/** ZIP bytes. Checksums cover every file except manifest.json. */
export function buildCaptainDataExportZip(
  data: object,
  options?: { appSha?: string | null },
): Uint8Array {
  const record = data as Record<string, unknown>;
  const exportedAt =
    typeof record.exportedAt === "string"
      ? record.exportedAt
      : new Date().toISOString();
  const userId = typeof record.userId === "string" ? record.userId : null;
  const sectionKeys = Object.keys(record)
    .filter((key) => !MANIFEST_ONLY.has(key))
    .sort();

  const texts: Record<string, string> = {
    "README-de.md": readme("de", sectionKeys),
    "README-en.md": readme("en", sectionKeys),
  };
  const sections: Record<string, number> = {};
  for (const key of sectionKeys) {
    const value = record[key];
    sections[key] = sectionCount(value);
    texts[`${key}.json`] = JSON.stringify(value);
    if (
      (CSV_SECTIONS as readonly string[]).includes(key) &&
      Array.isArray(value)
    ) {
      texts[`${key}.csv`] = rowsToExportCsv(value);
    }
  }

  const files: DataExportManifest["files"] = {};
  const encoded: Record<string, Uint8Array> = {};
  for (const name of Object.keys(texts).sort()) {
    const bytes = strToU8(texts[name] ?? "");
    encoded[name] = bytes;
    files[name] = { sha256: sha256Hex(bytes), bytes: bytes.byteLength };
  }

  const manifest: DataExportManifest = {
    schemaVersion: DATA_EXPORT_SCHEMA_VERSION,
    exportedAt,
    userId,
    appSha: exportAppSha(options?.appSha),
    sections,
    files,
  };
  encoded["manifest.json"] = strToU8(JSON.stringify(manifest));

  const sorted: Record<string, Uint8Array> = {};
  for (const name of Object.keys(encoded).sort()) {
    const bytes = encoded[name];
    if (bytes) sorted[name] = bytes;
  }
  return zipSync(sorted);
}
