import { createHash, randomUUID } from "node:crypto";

import { strFromU8, unzipSync } from "fflate";

import { isBudgetEntrySystemNote } from "@/lib/captain/budget/budget-entry-notes-shared";

/** Compressed ZIP cap. Uncompressed bytes have a separate cap. */
export const MAX_DATA_EXPORT_ZIP_BYTES = 20 * 1024 * 1024;

const MAX_UNZIPPED_BYTES = 80 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 400;

/** Must match DATA_EXPORT_SCHEMA_VERSION in the archive builder. */
export const RESTORE_SCHEMA_VERSION = 1;

const SECRET_KEY_PATTERN =
  /(api_?key|token|secret|password|recovery|cipher|encrypted)/i;

/**
 * Same denied set as export-sanitize. Duplicated so this planner does not
 * import decrypt or server-only crypto.
 */
const DENIED_KEYS = new Set([
  "passwordhash",
  "secreten",
  "codehash",
  "sessiontoken",
  "bookdekwrapped",
  "xpubencrypted",
  "tokenencrypted",
  "apikeyencrypted",
  "userkeyencrypted",
  "refreshencrypted",
  "confirmtokenhash",
  "unsubscribetokenhash",
  "refresh_token",
  "access_token",
  "id_token",
  "session_token",
  "token_hash",
]);

/** True when a key must not be written back from an export. */
export function isRestoreDeniedKey(key: string): boolean {
  if (key.endsWith("Masked")) return false;
  if (DENIED_KEYS.has(key.toLowerCase())) return true;
  return SECRET_KEY_PATTERN.test(key);
}

/**
 * Sections the export includes and restore never writes.
 * Connect rows omit NOT NULL secrets, so they cannot be inserted.
 * Invites, billing, tax documents, and consent proof stay on the server:
 * an archive must not replace a plan, a Stripe id, or a retained invoice.
 */
export const RESTORE_SKIP_SECTIONS = [
  "auditLog",
  "account",
  "households",
  "householdMembers",
  "twoFactor",
  "passkeys",
  "sessions",
  "bankAisConnections",
  "btcWatchConnections",
  "etoroConnectConnections",
  "etoroConnectCashAccounts",
  "wealthapiConnectConnections",
  "wealthapiConnectCashAccounts",
  "ibkrConnectConnections",
  "ibkrConnectCashAccounts",
  "emailConsent",
  "householdInvites",
  "householdBilling",
  "householdEntitlementOverrides",
  "billingDonationEvents",
  "billingBtcpayInvoices",
  "billingTaxDocuments",
] as const;

/** Current-user rows. Updated in place. Never a second user. */
export const RESTORE_UPDATE_SECTIONS = [
  "profile",
  "settings",
  "notificationPrefs",
] as const;

/**
 * Insert order is parents first. Delete runs this list in reverse.
 * Names match the JSON files inside the Datenexport ZIP.
 */
export const RESTORE_INSERT_SECTIONS = [
  "userInstruments",
  "accounts",
  "holdings",
  "statementSleeves",
  "statementMarks",
  "tradingviewSignals",
  "transactions",
  "closedPositionsLegacy",
  "dividendsLegacy",
  "accountStatements",
  "householdContracts",
  "budgetEntries",
  "savingsGoals",
  "savingsGoalAccounts",
  "budgetRules",
  "budgetTransactions",
  "budgetReceiptLines",
  "budgetReceiptMatches",
  "receivableTerms",
  "receivableEvents",
  "receivableMatchRejects",
  "alerts",
  "watchlist",
  "watchlistStockScans",
  "aumSnapshots",
  "yearEndAum",
  "momentumSignals",
  "importJobs",
  "aiConversations",
  "aiInsightsCache",
  "overviewInsightStates",
  "helpArticleVotes",
  "whatsNewDismissals",
  "whatsNewVotes",
  "userFeedback",
  "signupAttribution",
  "securityMailSends",
  "aisImportWipeBatches",
  "accountMergeBatches",
] as const;

export type RestoreInsertSection = (typeof RESTORE_INSERT_SECTIONS)[number];

/** Book fields the export reveals. Restore seals them with the tenant key. */
export const RESTORE_SEAL_FIELDS: Record<string, readonly string[]> = {
  accounts: ["iban", "notes", "name"],
  budgetTransactions: ["payee", "bankPayee", "notes"],
  householdContracts: ["customerNumber", "notes"],
  accountStatements: ["iban"],
  bankAisConnections: ["remoteHolderName"],
  receivableTerms: ["matchKey"],
  budgetReceiptLines: ["title"],
  budgetEntries: ["notes"],
};

/** Plaintext values a seal field keeps as-is (system markers compared by text). */
const RESTORE_SEAL_KEEP: Record<string, (value: string) => boolean> = {
  budgetEntries: isBudgetEntrySystemNote,
};

export type DataExportRestoreCode =
  | "schema"
  | "checksum"
  | "too_large"
  | "file"
  | "disabled"
  | "not_owner"
  | "not_empty"
  | "unmapped"
  | "sql";

export class DataExportRestoreError extends Error {
  readonly code: DataExportRestoreCode;

  constructor(code: DataExportRestoreCode, message: string) {
    super(message);
    this.name = "DataExportRestoreError";
    this.code = code;
  }
}

export function dataExportRestoreHttpStatus(
  code: DataExportRestoreCode,
): number {
  switch (code) {
    case "disabled":
      return 404;
    case "not_owner":
      return 403;
    case "not_empty":
    case "unmapped":
      return 409;
    case "too_large":
      return 413;
    default:
      return 400;
  }
}

export type ParsedDataExport = {
  schemaVersion: number;
  sections: Record<string, unknown>;
};

export type PlannedDataExportRestore = {
  counts: Record<string, number>;
  skipped: string[];
  updated: string[];
  unmapped: string[];
  inserts: Record<string, Record<string, unknown>[]>;
  profile: Record<string, unknown> | null;
  settings: Record<string, unknown> | null;
  notificationPrefs: Record<string, unknown> | null;
};

type IdFactory = () => string;

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function sectionCount(value: unknown): number {
  if (Array.isArray(value)) return value.length;
  if (value && typeof value === "object") return 1;
  if (value == null) return 0;
  return 1;
}

function asRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter(
      (row): row is Record<string, unknown> =>
        !!row && typeof row === "object" && !Array.isArray(row),
    );
  }
  if (value && typeof value === "object") {
    return [value as Record<string, unknown>];
  }
  return [];
}

function walkStrings(
  value: unknown,
  fn: (key: string, val: string) => void,
): void {
  if (Array.isArray(value)) {
    for (const item of value) walkStrings(item, fn);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (typeof child === "string") fn(key, child);
    else walkStrings(child, fn);
  }
}

function remapValue(
  key: string,
  value: unknown,
  idMap: Map<string, string>,
): unknown {
  if ((key === "ownerId" || key === "invitedBy") && value === "other") {
    return null;
  }
  if (typeof value === "string") return idMap.get(value) ?? value;
  if (Array.isArray(value)) {
    return value.map((item) => remapValue(key, item, idMap));
  }
  if (value && typeof value === "object") {
    return remapRecord(value as Record<string, unknown>, idMap);
  }
  return value;
}

function remapRecord(
  row: Record<string, unknown>,
  idMap: Map<string, string>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (key.endsWith("Masked")) continue;
    if (isRestoreDeniedKey(key)) continue;
    out[key] = remapValue(key, value, idMap);
  }
  return out;
}

/** Validate schema version 1 and every manifest checksum. No database. */
export function parseDataExportZip(bytes: Uint8Array): ParsedDataExport {
  if (bytes.byteLength > MAX_DATA_EXPORT_ZIP_BYTES) {
    throw new DataExportRestoreError("too_large", "Export file is too large.");
  }

  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new DataExportRestoreError(
      "schema",
      "Export file is not a version 1 Westara data export.",
    );
  }

  const names = Object.keys(files);
  if (names.length === 0 || names.length > MAX_ZIP_ENTRIES) {
    throw new DataExportRestoreError(
      "schema",
      "Export file is not a version 1 Westara data export.",
    );
  }

  let unzipped = 0;
  for (const name of names) {
    unzipped += files[name]?.byteLength ?? 0;
    if (unzipped > MAX_UNZIPPED_BYTES) {
      throw new DataExportRestoreError(
        "too_large",
        "Export file is too large.",
      );
    }
  }

  const manifestBytes = files["manifest.json"];
  if (!manifestBytes) {
    throw new DataExportRestoreError(
      "schema",
      "Export file is not a version 1 Westara data export.",
    );
  }

  let manifest: {
    schemaVersion?: unknown;
    sections?: unknown;
    files?: unknown;
    userId?: unknown;
  };
  try {
    manifest = JSON.parse(strFromU8(manifestBytes)) as typeof manifest;
  } catch {
    throw new DataExportRestoreError(
      "schema",
      "Export file is not a version 1 Westara data export.",
    );
  }

  if (manifest.schemaVersion !== RESTORE_SCHEMA_VERSION) {
    throw new DataExportRestoreError(
      "schema",
      "Export file is not a version 1 Westara data export.",
    );
  }

  const listed = manifest.files;
  if (!listed || typeof listed !== "object" || Array.isArray(listed)) {
    throw new DataExportRestoreError(
      "schema",
      "Export file is not a version 1 Westara data export.",
    );
  }

  for (const [name, meta] of Object.entries(listed)) {
    const entry = files[name];
    const info = meta as { sha256?: unknown; bytes?: unknown };
    if (!entry || typeof info.sha256 !== "string") {
      throw new DataExportRestoreError(
        "checksum",
        "Export file checksum does not match.",
      );
    }
    if (sha256Hex(entry) !== info.sha256.toLowerCase()) {
      throw new DataExportRestoreError(
        "checksum",
        "Export file checksum does not match.",
      );
    }
    if (typeof info.bytes === "number" && info.bytes !== entry.byteLength) {
      throw new DataExportRestoreError(
        "checksum",
        "Export file checksum does not match.",
      );
    }
  }

  for (const name of names) {
    if (name === "manifest.json") continue;
    if (!(name in listed)) {
      throw new DataExportRestoreError(
        "checksum",
        "Export file checksum does not match.",
      );
    }
  }

  const sectionMeta = manifest.sections;
  if (
    !sectionMeta ||
    typeof sectionMeta !== "object" ||
    Array.isArray(sectionMeta)
  ) {
    throw new DataExportRestoreError(
      "schema",
      "Export file is not a version 1 Westara data export.",
    );
  }

  const sections: Record<string, unknown> = {};
  for (const [key, count] of Object.entries(sectionMeta)) {
    const jsonName = `${key}.json`;
    const jsonBytes = files[jsonName];
    if (!jsonBytes) {
      throw new DataExportRestoreError(
        "schema",
        "Export file is not a version 1 Westara data export.",
      );
    }
    try {
      sections[key] = JSON.parse(strFromU8(jsonBytes));
    } catch {
      throw new DataExportRestoreError(
        "schema",
        "Export file is not a version 1 Westara data export.",
      );
    }
    if (sectionCount(sections[key]) !== count) {
      throw new DataExportRestoreError(
        "schema",
        "Export file is not a version 1 Westara data export.",
      );
    }
  }

  return { schemaVersion: RESTORE_SCHEMA_VERSION, sections };
}

/**
 * Remap ids, drop secret keys and masked tails, and split skip / update / insert.
 * Does not write. Unmapped section names are reported.
 */
export function planDataExportRestore(
  parsed: ParsedDataExport,
  target: { userId: string; householdId: string },
  ids?: IdFactory,
): PlannedDataExportRestore {
  const nextId = ids ?? randomUUID;
  const { sections } = parsed;
  const userIds = new Set<string>();
  const householdIds = new Set<string>();

  for (const [section, value] of Object.entries(sections)) {
    if (section === "account" || section === "profile") {
      for (const row of asRows(value)) {
        if (typeof row.id === "string") userIds.add(row.id);
      }
    }
    if (section === "households") {
      for (const row of asRows(value)) {
        if (typeof row.id === "string") householdIds.add(row.id);
      }
    }
    walkStrings(value, (key, val) => {
      if (key === "userId") userIds.add(val);
      if (key === "householdId") householdIds.add(val);
    });
  }

  const idMap = new Map<string, string>();
  for (const userId of userIds) {
    if (userId && userId !== "other") idMap.set(userId, target.userId);
  }
  for (const householdId of householdIds) {
    if (!householdId || householdId === "other" || userIds.has(householdId)) {
      continue;
    }
    idMap.set(householdId, target.householdId);
  }
  for (const section of RESTORE_INSERT_SECTIONS) {
    for (const row of asRows(sections[section])) {
      if (typeof row.id === "string" && !idMap.has(row.id)) {
        idMap.set(row.id, nextId());
      }
    }
  }

  const counts: Record<string, number> = {};
  const skipped: string[] = [];
  const updated: string[] = [];
  const unmapped: string[] = [];
  const inserts: Record<string, Record<string, unknown>[]> = {};

  for (const [section, value] of Object.entries(sections)) {
    counts[section] = sectionCount(value);
    if ((RESTORE_SKIP_SECTIONS as readonly string[]).includes(section)) {
      skipped.push(section);
      continue;
    }
    if ((RESTORE_UPDATE_SECTIONS as readonly string[]).includes(section)) {
      if (counts[section] > 0) updated.push(section);
      continue;
    }
    if (!(RESTORE_INSERT_SECTIONS as readonly string[]).includes(section)) {
      unmapped.push(section);
      continue;
    }
    inserts[section] = asRows(value).map((row) => remapRecord(row, idMap));
  }

  const profileRow = asRows(sections.profile)[0];
  const settingsRow = asRows(sections.settings)[0];
  const prefsRow = asRows(sections.notificationPrefs)[0];

  return {
    counts,
    skipped: skipped.sort(),
    updated: updated.sort(),
    unmapped: unmapped.sort(),
    inserts,
    profile: profileRow ? remapRecord(profileRow, idMap) : null,
    settings: settingsRow ? remapRecord(settingsRow, idMap) : null,
    notificationPrefs: prefsRow ? remapRecord(prefsRow, idMap) : null,
  };
}

/** Sections with rows the planner cannot place. Those block a restore. */
export function blockingUnmappedSections(
  plan: PlannedDataExportRestore,
): string[] {
  return plan.unmapped.filter((section) => (plan.counts[section] ?? 0) > 0);
}

const ALREADY_SEALED = /^(?:enc:v1:|wrap:book:v1:)/;

/** Seal revealed book fields. Leaves ciphertext and empty values alone. */
export function sealPlannedBookFields(
  plan: PlannedDataExportRestore,
  seal: (plain: string) => string,
): PlannedDataExportRestore {
  const inserts: PlannedDataExportRestore["inserts"] = { ...plan.inserts };
  for (const [section, fields] of Object.entries(RESTORE_SEAL_FIELDS)) {
    const rows = inserts[section];
    if (!rows) continue;
    inserts[section] = rows.map((row) => {
      const next = { ...row };
      for (const field of fields) {
        const value = next[field];
        if (typeof value !== "string" || !value.trim()) continue;
        if (ALREADY_SEALED.test(value)) continue;
        if (RESTORE_SEAL_KEEP[section]?.(value)) continue;
        const sealed = seal(value);
        if (sealed) next[field] = sealed;
      }
      return next;
    });
  }
  return { ...plan, inserts };
}

export function revealBookPrefix(value: string): string {
  const prefix = "wrap:book:v1:";
  return value.startsWith(prefix) ? value.slice(prefix.length) : value;
}

const CANONICAL_STRIP = /^(?:id|exportedAt)$|(?:Id|At)$/;

/** Compare exports without ids, foreign keys, or timestamps. */
export function canonicalExportValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalExportValue);
  if (!value || typeof value !== "object") {
    return typeof value === "string" ? revealBookPrefix(value) : value;
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    if (CANONICAL_STRIP.test(key)) continue;
    if (key.endsWith("Masked") || isRestoreDeniedKey(key)) continue;
    const child = (value as Record<string, unknown>)[key];
    out[key] = canonicalExportValue(child);
  }
  return out;
}
