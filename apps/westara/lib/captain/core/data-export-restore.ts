import "server-only";

import { count, eq, getTableColumns, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";

import {
  blockingUnmappedSections,
  DataExportRestoreError,
  MAX_DATA_EXPORT_ZIP_BYTES,
  type ParsedDataExport,
  type PlannedDataExportRestore,
  parseDataExportZip,
  planDataExportRestore,
  RESTORE_INSERT_SECTIONS,
  type RestoreInsertSection,
  sealPlannedBookFields,
} from "@/lib/captain/core/data-export-restore-shared";
import {
  encryptHouseholdBookFieldWithDek,
  getHouseholdBookDek,
} from "@/lib/captain/crypto/household-envelope";
import { withServiceDb, withServiceDbTransaction } from "@/lib/db";
import {
  profiles,
  signupAttributions,
  userSettings,
} from "@/lib/db/auth-schema";
import { captainSecurityMailSends } from "@/lib/db/captain-sessions-schema";
import {
  accountMergeBatches,
  accountStatements,
  accounts,
  aiConversations,
  aiInsightsCache,
  aisImportWipeBatches,
  alerts,
  aumSnapshots,
  budgetEntries,
  budgetReceiptLines,
  budgetReceiptMatches,
  budgetRules,
  budgetTransactions,
  closedPositionsLegacy,
  dividendsLegacy,
  helpArticleVotes,
  holdings,
  householdContracts,
  importJobs,
  momentumSignals,
  overviewInsightStates,
  receivableEvents,
  receivableMatchRejects,
  receivableTerms,
  savingsGoalAccounts,
  savingsGoals,
  statementMarks,
  statementSleeves,
  transactions,
  userFeedback,
  userInstruments,
  watchlist,
  watchlistStockScans,
  whatsNewDismissals,
  whatsNewVotes,
  yearEndAum,
} from "@/lib/db/domain-schema";
import { tradingviewSignals } from "@/lib/db/tradingview-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import { isSovereign } from "@/lib/deployment/mode";
import { getPrimaryHouseholdForUser } from "@/lib/entitlements/household";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";
import { resolveDataExportRestoreEnabled } from "@/lib/ops/platform-runtime-settings-shared";

const INSERT_CHUNK = 200;

const RESTORE_TABLES: Record<RestoreInsertSection, PgTable> = {
  userInstruments,
  accounts,
  holdings,
  statementSleeves,
  statementMarks,
  tradingviewSignals,
  transactions,
  closedPositionsLegacy,
  dividendsLegacy,
  accountStatements,
  householdContracts,
  budgetEntries,
  savingsGoals,
  savingsGoalAccounts,
  budgetRules,
  budgetTransactions,
  budgetReceiptLines,
  budgetReceiptMatches,
  receivableTerms,
  receivableEvents,
  receivableMatchRejects,
  alerts,
  watchlist,
  watchlistStockScans,
  aumSnapshots,
  yearEndAum,
  momentumSignals,
  importJobs,
  aiConversations,
  aiInsightsCache,
  overviewInsightStates,
  helpArticleVotes,
  whatsNewDismissals,
  whatsNewVotes,
  userFeedback,
  signupAttribution: signupAttributions,
  securityMailSends: captainSecurityMailSends,
  aisImportWipeBatches,
  accountMergeBatches,
};

type ScopeName = "householdId" | "userId";

type ColumnShape = {
  columnType: string;
  dataType: string;
  notNull: boolean;
};

export type DataExportRestorePreview = {
  schemaVersion: number;
  empty: boolean;
  counts: Record<string, number>;
  skipped: string[];
  updated: string[];
  unmapped: string[];
};

export function restoreSectionTable(
  section: RestoreInsertSection,
): PgTable | null {
  return RESTORE_TABLES[section] ?? null;
}

/** householdId wins when the table has it. Otherwise userId. */
export function restoreSectionScope(
  section: RestoreInsertSection,
): ScopeName | null {
  const table = RESTORE_TABLES[section];
  if (!table) return null;
  const columns = getTableColumns(table);
  if ("householdId" in columns && columns.householdId) return "householdId";
  if ("userId" in columns && columns.userId) return "userId";
  return null;
}

function columnsOf(table: PgTable): Record<string, ColumnShape> {
  return getTableColumns(table) as unknown as Record<string, ColumnShape>;
}

/** Signed-in user when the table has userId. Household-only tables use householdId. */
function scopeFilter(
  table: PgTable,
  householdId: string,
  userId: string,
): unknown {
  const columns = getTableColumns(table) as Record<string, unknown>;
  const user = columns.userId;
  const household = columns.householdId;
  if (user) return eq(user as never, userId);
  if (household) return eq(household as never, householdId);
  return null;
}

function coerceColumn(column: ColumnShape, value: unknown): unknown {
  if (value == null) return null;
  const kind = column.columnType;
  if (
    (kind === "PgTimestamp" || kind === "PgTimestampString") &&
    (typeof value === "string" || typeof value === "number")
  ) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date;
  }
  if (kind === "PgDateString" && typeof value === "string") {
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
    return match?.[1] ?? value;
  }
  if (kind === "PgDate" && typeof value === "string") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date;
  }
  if (
    kind === "PgNumeric" &&
    (typeof value === "number" || typeof value === "bigint")
  ) {
    return String(value);
  }
  return value;
}

/** The export renames a few columns. Map them back before the column filter. */
function prepareSectionRow(
  section: string,
  row: Record<string, unknown>,
): Record<string, unknown> {
  const next = { ...row };
  if (
    section === "importJobs" &&
    next.errors == null &&
    next.counts &&
    typeof next.counts === "object"
  ) {
    next.errors = { persist: { counts: next.counts } };
    delete next.counts;
  }
  if (section === "userFeedback") {
    if (typeof next.body !== "string" && typeof next.text === "string") {
      next.body = next.text;
    }
    if (next.pageUrl == null && "pagePath" in next)
      next.pageUrl = next.pagePath;
    if (typeof next.topic !== "string") next.topic = "";
    if (typeof next.sentiment !== "string") next.sentiment = "";
    delete next.text;
    delete next.pagePath;
  }
  return next;
}

function fitRow(
  table: PgTable,
  row: Record<string, unknown>,
  scope: { userId: string; householdId: string },
): Record<string, unknown> {
  const columns = columnsOf(table);
  const out: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(columns)) {
    if (!Object.hasOwn(row, key)) continue;
    out[key] = coerceColumn(column, row[key]);
  }
  if (columns.userId?.notNull && (out.userId == null || out.userId === "")) {
    out.userId = scope.userId;
  }
  if (
    columns.householdId?.notNull &&
    (out.householdId == null || out.householdId === "")
  ) {
    out.householdId = scope.householdId;
  }
  return out;
}

async function assertRestoreEnabled(): Promise<void> {
  const settings = await ensurePlatformRuntimeSettingsLoaded();
  if (
    !resolveDataExportRestoreEnabled({
      flags: settings.flags,
      deploymentIsSovereign: isSovereign(),
      envRaw: process.env.DATA_EXPORT_RESTORE_ENABLED,
    })
  ) {
    throw new DataExportRestoreError("disabled", "Not found.");
  }
}

async function ownedHousehold(userId: string): Promise<string> {
  const household = await getPrimaryHouseholdForUser(userId);
  if (household?.role !== "owner") {
    throw new DataExportRestoreError(
      "not_owner",
      "Only the household owner can restore.",
    );
  }
  return household.id;
}

async function tenantHasRows(
  db: CaptainDb,
  householdId: string,
  userId: string,
): Promise<boolean> {
  for (const section of RESTORE_INSERT_SECTIONS) {
    const table = RESTORE_TABLES[section];
    const filter = scopeFilter(table, householdId, userId);
    if (!filter) continue;
    const rows = (await db
      .select({ n: count() })
      .from(table as never)
      .where(filter as never)) as Array<{ n: number | string | null }>;
    if (Number(rows[0]?.n ?? 0) > 0) return true;
  }
  return false;
}

async function tenantIsEmpty(
  householdId: string,
  userId: string,
): Promise<boolean> {
  return withServiceDb(
    async (db) => !(await tenantHasRows(db, householdId, userId)),
  );
}

function assertMapped(plan: PlannedDataExportRestore): void {
  const blocking = new Set(blockingUnmappedSections(plan));
  for (const section of RESTORE_INSERT_SECTIONS) {
    const rows = plan.inserts[section] ?? [];
    if (rows.length === 0) continue;
    if (!restoreSectionScope(section)) blocking.add(section);
  }
  if (blocking.size > 0) {
    throw new DataExportRestoreError(
      "unmapped",
      "Export has sections this version cannot restore.",
    );
  }
}

async function sealForHousehold(
  plan: PlannedDataExportRestore,
  householdId: string,
): Promise<PlannedDataExportRestore> {
  const dek = await getHouseholdBookDek(householdId);
  return sealPlannedBookFields(plan, (plain) => {
    return encryptHouseholdBookFieldWithDek(householdId, dek, plain) ?? plain;
  });
}

function updatePatch(
  table: PgTable,
  row: Record<string, unknown> | null,
  omit: string[],
  scope: { userId: string; householdId: string },
): Record<string, unknown> | null {
  if (!row) return null;
  const fitted = fitRow(table, row, scope);
  for (const key of omit) delete fitted[key];
  return Object.keys(fitted).length > 0 ? fitted : null;
}

async function writePlan(
  tx: CaptainDb,
  plan: PlannedDataExportRestore,
  scope: { userId: string; householdId: string },
  confirmReset: boolean,
): Promise<number> {
  await tx.execute(
    sql`select set_config('statement_timeout', '60s', true), set_config('idle_in_transaction_session_timeout', '60s', true)`,
  );
  await tx.execute(
    sql`select id from households where id = ${scope.householdId} for update`,
  );
  const occupied = await tenantHasRows(tx, scope.householdId, scope.userId);
  if (occupied && !confirmReset) {
    throw new DataExportRestoreError(
      "not_empty",
      "This household already has data. Confirm reset to replace it.",
    );
  }

  if (confirmReset) {
    for (const section of [...RESTORE_INSERT_SECTIONS].reverse()) {
      const table = RESTORE_TABLES[section];
      const filter = scopeFilter(table, scope.householdId, scope.userId);
      if (!filter) continue;
      await tx.delete(table as never).where(filter as never);
    }
  }

  const profilePatch = updatePatch(profiles, plan.profile, ["id"], scope);
  if (profilePatch) {
    await tx
      .update(profiles as never)
      .set(profilePatch as never)
      .where(eq(profiles.id, scope.userId));
  }

  const settingsPatch = updatePatch(
    userSettings,
    plan.settings,
    ["userId"],
    scope,
  );
  const prefsPatch = updatePatch(
    userSettings,
    plan.notificationPrefs,
    ["userId"],
    scope,
  );
  const settings = { ...settingsPatch, ...prefsPatch };
  if (Object.keys(settings).length > 0) {
    await tx
      .update(userSettings as never)
      .set(settings as never)
      .where(eq(userSettings.userId, scope.userId));
  }

  let restored = 0;
  for (const section of RESTORE_INSERT_SECTIONS) {
    const table = RESTORE_TABLES[section];
    const source = plan.inserts[section] ?? [];
    const rows = source
      .map((row) => fitRow(table, prepareSectionRow(section, row), scope))
      .filter((row) => Object.keys(row).length > 0);
    for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
      const chunk = rows.slice(i, i + INSERT_CHUNK);
      await tx.insert(table as never).values(chunk as never);
    }
    restored += rows.length;
  }
  return restored;
}

async function loadPlan(
  userId: string,
  bytes: Uint8Array,
): Promise<{
  householdId: string;
  plan: PlannedDataExportRestore;
  parsed: ParsedDataExport;
}> {
  await assertRestoreEnabled();
  const householdId = await ownedHousehold(userId);
  const parsed = parseDataExportZip(bytes);
  const plan = planDataExportRestore(parsed, { userId, householdId });
  return { householdId, plan, parsed };
}

export async function readDataExportRestoreZip(
  form: FormData,
): Promise<Uint8Array> {
  const file = form.get("file");
  if (!(file instanceof Blob)) {
    throw new DataExportRestoreError("file", "Choose a ZIP export.");
  }
  if (file.size > MAX_DATA_EXPORT_ZIP_BYTES) {
    throw new DataExportRestoreError("too_large", "Export file is too large.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_DATA_EXPORT_ZIP_BYTES) {
    throw new DataExportRestoreError("too_large", "Export file is too large.");
  }
  return bytes;
}

/** Counts only. No writes. */
export async function previewCaptainDataExportRestore(
  userId: string,
  bytes: Uint8Array,
): Promise<DataExportRestorePreview> {
  const { householdId, plan, parsed } = await loadPlan(userId, bytes);
  const empty = await tenantIsEmpty(householdId, userId);
  return {
    schemaVersion: parsed.schemaVersion,
    empty,
    counts: plan.counts,
    skipped: plan.skipped,
    updated: plan.updated,
    unmapped: plan.unmapped,
  };
}

/**
 * One transaction. Locks the household, re-checks the signed-in user's rows,
 * and deletes those rows only when confirmReset is still true.
 */
export async function restoreCaptainDataExport(
  userId: string,
  bytes: Uint8Array,
  confirmReset: boolean,
): Promise<{ restored: number }> {
  const { householdId, plan } = await loadPlan(userId, bytes);
  assertMapped(plan);
  const empty = await tenantIsEmpty(householdId, userId);
  if (!empty && !confirmReset) {
    throw new DataExportRestoreError(
      "not_empty",
      "This household already has data. Confirm reset to replace it.",
    );
  }
  const sealed = await sealForHousehold(plan, householdId);
  try {
    const restored = await withServiceDbTransaction(async (tx) => {
      return writePlan(tx, sealed, { userId, householdId }, confirmReset);
    });
    return { restored };
  } catch (err) {
    if (err instanceof DataExportRestoreError) throw err;
    throw new DataExportRestoreError("sql", "Could not restore the export.");
  }
}
