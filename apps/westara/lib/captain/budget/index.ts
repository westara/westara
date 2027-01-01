import "server-only";

import { and, asc, eq } from "drizzle-orm";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import {
  type BudgetApplyScope,
  resolveApplyScopeMonths,
} from "@/lib/captain/budget/budget-apply-scope-shared";
import {
  BUDGET_UNSCHEDULED_RECURRENCE,
  type BudgetEntryKind,
  type BudgetFlow,
  type BudgetRecurrence,
  budgetEntryRecurrenceDbValue,
  budgetFlowForCategory,
  isBudgetRecurrence,
  normalizeBudgetCategory,
  normalizeBudgetEntryKind,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  loadBudgetEntryNotesSealer,
  revealBudgetEntryNotes,
  sealBudgetEntryNotes,
} from "@/lib/captain/budget/budget-entry-notes-crypto";
import { isBudgetTransactionRollupEntry } from "@/lib/captain/budget/budget-rollup-shared";
import {
  type BudgetEntryRow,
  type BudgetLineClassificationRef,
  summarizeBudgetByYear,
} from "@/lib/captain/budget/budget-shared";
import type { CaptainDb } from "@/lib/db";
import { budgetEntries } from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import type {
  BudgetDraftApplyLineInput,
  BudgetEntryApplyScopeInput,
  BudgetEntryCreateInput,
  BudgetEntryDeleteLineInput,
  BudgetEntryPatchInput,
} from "@/lib/validations";

export type {
  BudgetEntryRow,
  BudgetLineClassificationRef,
  BudgetYearSummary,
  YearForecastLine,
  YearForecastTable,
} from "@/lib/captain/budget/budget-shared";
export {
  buildCategoryBreakdown,
  buildMonthlyTrend,
  buildRecentActivity,
  buildYearForecastTable,
  filterBudgetByFlow,
  filterBudgetByKind,
  filterBudgetByYear,
  filterBudgetByYearMonth,
  hasMultipleClassificationsForCategory,
  listMonthsForYear,
  monthLabel,
  periodLabel,
  spendProgressPct,
  summarizeBudgetByYear,
  summarizeMonthCashFlow,
  summarizeMonthTotals,
} from "@/lib/captain/budget/budget-shared";

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeFlow(value: string | null | undefined): BudgetFlow {
  return value === "income" ? "income" : "expense";
}

function normalizeRecurrence(
  entryKind: string,
  recurrence: string | null | undefined,
): BudgetRecurrence | null {
  const kind = normalizeBudgetEntryKind(entryKind);
  if (kind !== "fixed") return null;
  // Empty string = fixed bill without a billing rhythm (Insurance).
  if (recurrence == null || recurrence === "") return null;
  if (isBudgetRecurrence(recurrence)) {
    return recurrence as BudgetRecurrence;
  }
  return "monthly";
}

function recurrenceDbValue(
  entryKind: BudgetEntryRow["entryKind"],
  recurrence: BudgetRecurrence | null | undefined,
): string {
  return budgetEntryRecurrenceDbValue(entryKind, recurrence);
}

function mapBudgetRow(row: {
  id: string;
  year: number;
  month: number;
  category: string;
  flow: string;
  entryKind: string;
  recurrence: string | null;
  planned: string | number;
  actual: string | number;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  userId?: string;
}): BudgetEntryRow {
  const planned = num(row.planned) ?? 0;
  const actual = num(row.actual) ?? 0;
  const entryKind = normalizeBudgetEntryKind(row.entryKind);
  const flow = normalizeFlow(row.flow);
  return {
    id: row.id,
    year: row.year,
    month: row.month,
    category: normalizeBudgetCategory(row.category, flow),
    flow,
    entryKind,
    recurrence: normalizeRecurrence(entryKind, row.recurrence),
    planned,
    actual,
    variance: actual - planned,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    userId: row.userId,
  };
}

export async function getBudgetRows(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetEntryRow[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  const rows = await withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select({
        id: budgetEntries.id,
        userId: budgetEntries.userId,
        year: budgetEntries.year,
        month: budgetEntries.month,
        category: budgetEntries.category,
        flow: budgetEntries.flow,
        entryKind: budgetEntries.entryKind,
        recurrence: budgetEntries.recurrence,
        planned: budgetEntries.planned,
        actual: budgetEntries.actual,
        notes: budgetEntries.notes,
        createdAt: budgetEntries.createdAt,
        updatedAt: budgetEntries.updatedAt,
      })
      .from(budgetEntries)
      .where(ledgerUserIdPredicate(budgetEntries.userId, scope.filterUserIds))
      .orderBy(
        asc(budgetEntries.year),
        asc(budgetEntries.month),
        asc(budgetEntries.flow),
        asc(budgetEntries.entryKind),
        asc(budgetEntries.category),
      );

    return rows.map((row) => mapBudgetRow(row));
  });
  return revealBudgetEntryNotes(rows);
}

export async function createBudgetEntry(
  actorUserId: string,
  input: BudgetEntryCreateInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetEntryRow> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const sealedNotes = await sealBudgetEntryNotes(userId, input.notes ?? null);
  const stored = await withHouseholdLedgerWrite(scope, async (db) => {
    const flow = input.flow ?? budgetFlowForCategory(input.category);
    const category = normalizeBudgetCategory(input.category, flow);
    // Allow user-defined custom categories in addition to the canonical list.

    const entryKind = input.entryKind;
    const recurrence = recurrenceDbValue(entryKind, input.recurrence);
    const [existing] = await db
      .select({ id: budgetEntries.id })
      .from(budgetEntries)
      .where(
        and(
          eq(budgetEntries.userId, userId),
          eq(budgetEntries.year, input.year),
          eq(budgetEntries.month, input.month),
          eq(budgetEntries.category, category),
          eq(budgetEntries.entryKind, entryKind),
          eq(budgetEntries.recurrence, recurrence),
          eq(budgetEntries.flow, flow),
        ),
      )
      .limit(1);

    if (existing) throw new Error("DUPLICATE_CATEGORY");

    const [row] = await db
      .insert(budgetEntries)
      .values({
        userId,
        year: input.year,
        month: input.month,
        category,
        flow,
        entryKind,
        recurrence,
        planned: String(input.planned),
        actual: String(input.actual),
        notes: sealedNotes,
      })
      .returning();

    if (!row) throw new Error("INSERT_FAILED");
    return mapBudgetRow(row);
  });
  const [mapped = stored] = await revealBudgetEntryNotes([stored]);

  await recordStaffDomainMutation({
    actorUserId,
    action: "data.budget_entry.create",
    entityType: "budget_entry",
    entityId: mapped.id,
    metadata: {
      year: mapped.year,
      month: mapped.month,
      category: mapped.category,
      flow: mapped.flow,
      entryKind: mapped.entryKind,
      dataUserId: userId,
    },
  });
  return mapped;
}

export async function updateBudgetEntry(
  actorUserId: string,
  entryId: string,
  patch: BudgetEntryPatchInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetEntryRow | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  const stored = await withHouseholdLedgerWrite(scope, async (db) => {
    const [target] = await db
      .select({
        userId: budgetEntries.userId,
        entryKind: budgetEntries.entryKind,
        recurrence: budgetEntries.recurrence,
        notes: budgetEntries.notes,
      })
      .from(budgetEntries)
      .where(
        and(
          eq(budgetEntries.id, entryId),
          ledgerUserIdPredicate(budgetEntries.userId, scope.filterUserIds),
        ),
      )
      .limit(1);

    if (!target) return null;
    if (
      !canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: target.userId,
        filter: scope.filter,
      })
    ) {
      throw new HouseholdWriteAccessError();
    }
    const userId = target.userId;

    const isRollup = isBudgetTransactionRollupEntry(target);

    if (isRollup) {
      // Never rewrite rollup marker notes/kind — that demotes the row so later
      // delete-line DELETEs it and wipes transaction-driven actuals.
      const [row] = await db
        .update(budgetEntries)
        .set({
          ...(patch.planned != null ? { planned: String(patch.planned) } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(eq(budgetEntries.id, entryId), eq(budgetEntries.userId, userId)),
        )
        .returning();
      return row ? mapBudgetRow(row) : null;
    }

    const category =
      patch.category != null
        ? normalizeBudgetCategory(
            patch.category,
            patch.flow ?? budgetFlowForCategory(patch.category),
          )
        : undefined;
    if (category != null) {
      // Allow user-defined custom categories in addition to canonical list.
    }

    let recurrencePatch: string | undefined;
    if (patch.entryKind === "one_time") {
      recurrencePatch = BUDGET_UNSCHEDULED_RECURRENCE;
    } else if (patch.recurrence !== undefined) {
      // Explicit null = fixed without rhythm; set empty DB recurrence.
      recurrencePatch =
        patch.recurrence === null
          ? BUDGET_UNSCHEDULED_RECURRENCE
          : patch.recurrence;
    } else if (patch.entryKind === "fixed") {
      recurrencePatch = "monthly";
    } else if (patch.entryKind === "variable") {
      recurrencePatch = BUDGET_UNSCHEDULED_RECURRENCE;
    }
    const notesPatch =
      patch.notes !== undefined
        ? await sealBudgetEntryNotes(userId, patch.notes)
        : undefined;

    const [row] = await db
      .update(budgetEntries)
      .set({
        ...(category != null ? { category } : {}),
        ...(patch.flow != null ? { flow: patch.flow } : {}),
        ...(patch.entryKind != null ? { entryKind: patch.entryKind } : {}),
        ...(recurrencePatch !== undefined
          ? { recurrence: recurrencePatch }
          : {}),
        ...(patch.year != null ? { year: patch.year } : {}),
        ...(patch.month != null ? { month: patch.month } : {}),
        ...(patch.planned != null ? { planned: String(patch.planned) } : {}),
        ...(patch.actual != null ? { actual: String(patch.actual) } : {}),
        ...(notesPatch !== undefined ? { notes: notesPatch } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(budgetEntries.id, entryId), eq(budgetEntries.userId, userId)),
      )
      .returning();

    return row ? mapBudgetRow(row) : null;
  });
  const mapped = stored
    ? ((await revealBudgetEntryNotes([stored]))[0] ?? stored)
    : null;

  if (mapped) {
    await recordStaffDomainMutation({
      actorUserId,
      action: "data.budget_entry.update",
      entityType: "budget_entry",
      entityId: mapped.id,
      metadata: {
        year: mapped.year,
        month: mapped.month,
        category: mapped.category,
        flow: mapped.flow,
        entryKind: mapped.entryKind,
        dataUserId: scope.writeUserId,
      },
    });
  }
  return mapped;
}

export async function deleteBudgetEntry(
  actorUserId: string,
  entryId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<boolean> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return false;
  const result = await withHouseholdLedgerWrite(scope, async (db) => {
    // CRITICAL INVARIANT: Never delete a rollup marker row (the authoritative
    // carrier of Istwerte actuals for a (year,month,category,flow) bucket).
    // Rollup rows are identified by entryKind=variable, recurrence='', notes='Auto-rollup from transactions'.
    // Plan mutations (including "Clear this month" or entry delete from UI) must
    // preserve the row and actual data. We zero planned instead.
    const [target] = await db
      .select({
        userId: budgetEntries.userId,
        year: budgetEntries.year,
        month: budgetEntries.month,
        category: budgetEntries.category,
        flow: budgetEntries.flow,
        entryKind: budgetEntries.entryKind,
        recurrence: budgetEntries.recurrence,
        notes: budgetEntries.notes,
      })
      .from(budgetEntries)
      .where(
        and(
          eq(budgetEntries.id, entryId),
          ledgerUserIdPredicate(budgetEntries.userId, scope.filterUserIds),
        ),
      )
      .limit(1);

    if (!target) return { ok: false as const, meta: null };
    if (
      !canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: target.userId,
        filter: scope.filter,
      })
    ) {
      throw new HouseholdWriteAccessError();
    }
    const userId = target.userId;

    if (isBudgetTransactionRollupEntry(target)) {
      await db
        .update(budgetEntries)
        .set({ planned: "0", updatedAt: new Date() })
        .where(
          and(eq(budgetEntries.id, entryId), eq(budgetEntries.userId, userId)),
        );
      return {
        ok: true as const,
        meta: {
          year: target.year,
          month: target.month,
          category: target.category,
          flow: target.flow,
          entryKind: target.entryKind,
          rollupPreserved: true,
        },
      };
    }

    const deleted = await db
      .delete(budgetEntries)
      .where(
        and(eq(budgetEntries.id, entryId), eq(budgetEntries.userId, userId)),
      )
      .returning({ id: budgetEntries.id });
    if (deleted.length === 0) return { ok: false as const, meta: null };
    return {
      ok: true as const,
      meta: {
        year: target.year,
        month: target.month,
        category: target.category,
        flow: target.flow,
        entryKind: target.entryKind,
        rollupPreserved: false,
      },
    };
  });

  if (result.ok && result.meta) {
    await recordStaffDomainMutation({
      actorUserId,
      action: "data.budget_entry.delete",
      entityType: "budget_entry",
      entityId: entryId,
      metadata: {
        ...result.meta,
        dataUserId: scope.writeUserId,
      },
    });
  }
  return result.ok;
}

export async function deleteBudgetPlannedLine(
  actorUserId: string,
  input: BudgetEntryDeleteLineInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<number> {
  const flow = input.flow ?? budgetFlowForCategory(input.category);
  const category = normalizeBudgetCategory(input.category, flow);
  // Allow custom categories.

  const entryKind = input.entryKind;
  const recurrence = recurrenceDbValue(entryKind, input.recurrence);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);

  const affected = await withHouseholdLedgerWrite(scope, async (db) => {
    // CRITICAL INVARIANT (same as deleteBudgetEntry): never DELETE rollup marker rows.
    // A "Remove plan line" or year-scoped clear that matches the rollup classification
    // (variable + '' + auto-rollup note) must zero `planned` instead. This keeps
    // Istwerte actuals (from budget_transactions) visible in /budget/spend cards/KPIs
    // even after plan mutations.
    const candidates = await db
      .select({
        id: budgetEntries.id,
        entryKind: budgetEntries.entryKind,
        recurrence: budgetEntries.recurrence,
        notes: budgetEntries.notes,
      })
      .from(budgetEntries)
      .where(
        and(
          eq(budgetEntries.userId, userId),
          eq(budgetEntries.year, input.year),
          eq(budgetEntries.category, category),
          eq(budgetEntries.flow, flow),
          eq(budgetEntries.entryKind, entryKind),
          eq(budgetEntries.recurrence, recurrence),
        ),
      );

    let count = 0;
    for (const cand of candidates) {
      if (isBudgetTransactionRollupEntry(cand)) {
        await db
          .update(budgetEntries)
          .set({ planned: "0", updatedAt: new Date() })
          .where(
            and(
              eq(budgetEntries.id, cand.id),
              eq(budgetEntries.userId, userId),
            ),
          );
        count += 1;
      } else {
        const del = await db
          .delete(budgetEntries)
          .where(
            and(
              eq(budgetEntries.id, cand.id),
              eq(budgetEntries.userId, userId),
            ),
          )
          .returning({ id: budgetEntries.id });
        count += del.length;
      }
    }
    return count;
  });

  if (affected > 0) {
    await recordStaffDomainMutation({
      actorUserId,
      action: "data.budget_entry.delete_line",
      entityType: "budget_entry",
      metadata: {
        year: input.year,
        category,
        flow,
        entryKind,
        affected,
        dataUserId: userId,
      },
    });
  }
  return affected;
}

async function findBudgetLineRow(
  db: CaptainDb,
  userId: string,
  args: {
    year: number;
    month: number;
    category: string;
    flow: BudgetFlow;
    entryKind: BudgetEntryRow["entryKind"];
    recurrence: string;
  },
) {
  const [row] = await db
    .select()
    .from(budgetEntries)
    .where(
      and(
        eq(budgetEntries.userId, userId),
        eq(budgetEntries.year, args.year),
        eq(budgetEntries.month, args.month),
        eq(budgetEntries.category, args.category),
        eq(budgetEntries.entryKind, args.entryKind),
        eq(budgetEntries.recurrence, args.recurrence),
        eq(budgetEntries.flow, args.flow),
      ),
    )
    .limit(1);
  return row ?? null;
}

async function upsertBudgetPlannedRow(
  db: CaptainDb,
  userId: string,
  args: {
    year: number;
    month: number;
    category: string;
    flow: BudgetFlow;
    entryKind: BudgetEntryRow["entryKind"];
    recurrence: string;
    planned: number;
    notes: string | null;
    applyNotes: boolean;
  },
): Promise<BudgetEntryRow> {
  const existing = await findBudgetLineRow(db, userId, args);
  if (existing) {
    const [row] = await db
      .update(budgetEntries)
      .set({
        planned: String(args.planned),
        ...(args.applyNotes ? { notes: args.notes } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(budgetEntries.id, existing.id),
          eq(budgetEntries.userId, userId),
        ),
      )
      .returning();
    if (!row) throw new Error("UPDATE_FAILED");
    return mapBudgetRow(row);
  }

  const [row] = await db
    .insert(budgetEntries)
    .values({
      userId,
      year: args.year,
      month: args.month,
      category: args.category,
      flow: args.flow,
      entryKind: args.entryKind,
      recurrence: args.recurrence,
      planned: String(args.planned),
      actual: "0",
      notes: args.applyNotes ? args.notes : null,
    })
    .returning();
  if (!row) throw new Error("INSERT_FAILED");
  return mapBudgetRow(row);
}

export async function applyBudgetDraftFromActualsPlan(
  actorUserId: string,
  lines: BudgetDraftApplyLineInput[],
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{
  created: number;
  updated: number;
  skipped: number;
}> {
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const ledger = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(ledger);
  const sealNotes = await loadBudgetEntryNotesSealer(userId);

  await withHouseholdLedgerWrite(ledger, async (db) => {
    for (const line of lines) {
      try {
        const flow = line.flow ?? budgetFlowForCategory(line.category);
        const category = normalizeBudgetCategory(line.category, flow);
        if (!category.trim()) {
          skipped++;
          continue;
        }

        const entryKind = line.entryKind;
        const recurrence = recurrenceDbValue(entryKind, line.recurrence);
        const notes = sealNotes(line.notes ?? null);

        if (line.entryId) {
          const [existingById] = await db
            .select()
            .from(budgetEntries)
            .where(
              and(
                eq(budgetEntries.id, line.entryId),
                eq(budgetEntries.userId, userId),
              ),
            )
            .limit(1);

          if (existingById) {
            const [row] = await db
              .update(budgetEntries)
              .set({
                planned: String(line.planned),
                notes,
                updatedAt: new Date(),
              })
              .where(
                and(
                  eq(budgetEntries.id, line.entryId),
                  eq(budgetEntries.userId, userId),
                ),
              )
              .returning();
            if (!row) {
              skipped++;
              continue;
            }
            updated++;
            continue;
          }
        }

        const existing = await findBudgetLineRow(db, userId, {
          year: line.year,
          month: line.month,
          category,
          flow,
          entryKind,
          recurrence,
        });

        await upsertBudgetPlannedRow(db, userId, {
          year: line.year,
          month: line.month,
          category,
          flow,
          entryKind,
          recurrence,
          planned: line.planned,
          notes,
          applyNotes: true,
        });

        if (existing) updated++;
        else created++;
      } catch {
        skipped++;
      }
    }
  });

  return { created, updated, skipped };
}

export async function applyBudgetPlannedScope(
  actorUserId: string,
  input: BudgetEntryApplyScopeInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetEntryRow[]> {
  const flow = input.flow ?? budgetFlowForCategory(input.category);
  const category = normalizeBudgetCategory(input.category, flow);
  // Allow user-defined custom categories.
  const ledger = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(ledger);

  const entryKind = input.entryKind;
  const recurrence = recurrenceDbValue(entryKind, input.recurrence);
  const months = resolveApplyScopeMonths(input.scope, input.month);
  const notes = await sealBudgetEntryNotes(userId, input.notes ?? null);

  const stored = await withHouseholdLedgerWrite(ledger, async (db) => {
    if (input.entryId) {
      const [anchor] = await db
        .select({ id: budgetEntries.id })
        .from(budgetEntries)
        .where(
          and(
            eq(budgetEntries.id, input.entryId),
            eq(budgetEntries.userId, userId),
          ),
        )
        .limit(1);
      if (!anchor) throw new Error("ENTRY_NOT_FOUND");
    }

    const results: BudgetEntryRow[] = [];
    for (const month of months) {
      const applyNotes = month === input.month;
      const row = await upsertBudgetPlannedRow(db, userId, {
        year: input.year,
        month,
        category,
        flow,
        entryKind,
        recurrence,
        planned: input.planned,
        notes,
        applyNotes,
      });
      results.push(row);
    }
    return results;
  });
  return revealBudgetEntryNotes(stored);
}

export async function getBudgetPageData(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
) {
  const calendarYear = new Date().getFullYear();
  const rows = await getBudgetRows(userId, personFilter);
  const years = summarizeBudgetByYear(rows);
  const defaultYear = years[0]?.year ?? calendarYear;
  const monthsForYear = [
    ...new Set(rows.filter((r) => r.year === defaultYear).map((r) => r.month)),
  ].sort((a, b) => a - b);
  const defaultMonth = monthsForYear[monthsForYear.length - 1] ?? 1;

  return {
    rows,
    years,
    defaultYear,
    defaultMonth,
  };
}

/**
 * Migrates (reclassifies) a budget forecast line's entryKind (Rechnungstyp) and/or
 * recurrence (Rhythmus) for the affected months in a year.
 *
 * - Runs inside the household ledger transaction.
 * - Only affects direct anchor rows for the old key whose `month` is within the resolved scope.
 * - Skips rollup marker rows (actuals are never touched by reclassification).
 * - Carries over `planned`, `notes`, and `actual` from the source row.
 * - If a row already exists under the *new* (kind, recurrence) for a target month,
 *   its planned value is *replaced* (consistent with upsert behavior in apply-scope).
 *   No amount summing is performed.
 * - For spread lines (fixed + non-monthly), only the anchor row(s) whose primary month
 *   falls in the scope are moved; the new classification will apply its own spreading
 *   on render. Prefer "full_year" scope when changing rhythm on spread lines.
 * - Does not touch rows outside the scope months.
 */
export async function migrateBudgetLineClassification(
  actorUserId: string,
  year: number,
  oldRef: BudgetLineClassificationRef,
  newKind: BudgetEntryKind,
  newRecurrence: BudgetRecurrence | null,
  scope: BudgetApplyScope,
  anchorMonth = 1,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ moved: number; deleted: number; entries: BudgetEntryRow[] }> {
  const ledger = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(ledger);
  const flow = oldRef.flow;
  const category = normalizeBudgetCategory(oldRef.category, flow);
  const oldEntryKind = oldRef.entryKind;
  const oldRecDb = recurrenceDbValue(oldEntryKind, oldRef.recurrence);
  const newRecDb = recurrenceDbValue(newKind, newRecurrence);
  const scopeMonths = resolveApplyScopeMonths(scope, anchorMonth);

  const result = await withHouseholdLedgerWrite(ledger, async (db) => {
    // Find all candidate source anchors for the old classification (in the year)
    const candidates = await db
      .select()
      .from(budgetEntries)
      .where(
        and(
          eq(budgetEntries.userId, userId),
          eq(budgetEntries.year, year),
          eq(budgetEntries.category, category),
          eq(budgetEntries.flow, flow),
          eq(budgetEntries.entryKind, oldEntryKind),
          eq(budgetEntries.recurrence, oldRecDb),
        ),
      );

    // Filter to anchors inside scope whose month matches + exclude rollups AND any rows carrying actual > 0.
    // Rollup markers (and any row with Ist data) must never be moved by reclassify;
    // actuals live in the pooled rollup row for the bucket. This prevents desync between
    // budget_transactions and the displayed plan classification.
    const toMigrate = candidates.filter((r) => {
      if (isBudgetTransactionRollupEntry(r)) return false;
      if ((num(r.actual) ?? 0) > 0) return false;
      return scopeMonths.includes(r.month);
    });

    let deleted = 0;
    const resultingEntries: BudgetEntryRow[] = [];

    for (const oldRow of toMigrate) {
      // Delete the old anchor row (scoped by id for safety)
      const delRes = await db
        .delete(budgetEntries)
        .where(
          and(
            eq(budgetEntries.id, oldRow.id),
            eq(budgetEntries.userId, userId),
          ),
        )
        .returning({ id: budgetEntries.id });

      if (delRes.length > 0) {
        deleted += delRes.length;
      }

      const plannedVal = num(oldRow.planned) ?? 0;
      // Same user, same household key: a sealed note moves as stored.
      const notesVal = oldRow.notes ?? null;
      const actualVal = num(oldRow.actual) ?? 0;

      // Find if target (new key) already exists for this month
      const [existingTarget] = await db
        .select({ id: budgetEntries.id })
        .from(budgetEntries)
        .where(
          and(
            eq(budgetEntries.userId, userId),
            eq(budgetEntries.year, year),
            eq(budgetEntries.month, oldRow.month),
            eq(budgetEntries.category, category),
            eq(budgetEntries.flow, flow),
            eq(budgetEntries.entryKind, newKind),
            eq(budgetEntries.recurrence, newRecDb),
          ),
        )
        .limit(1);

      if (existingTarget) {
        // Overwrite planned + notes (existing behavior for apply/upsert)
        const [updated] = await db
          .update(budgetEntries)
          .set({
            planned: String(plannedVal),
            notes: notesVal,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(budgetEntries.id, existingTarget.id),
              eq(budgetEntries.userId, userId),
            ),
          )
          .returning();
        if (updated) {
          resultingEntries.push(mapBudgetRow(updated));
        }
      } else {
        const [inserted] = await db
          .insert(budgetEntries)
          .values({
            userId,
            year,
            month: oldRow.month,
            category,
            flow,
            entryKind: newKind,
            recurrence: newRecDb,
            planned: String(plannedVal),
            actual: String(actualVal),
            notes: notesVal,
          })
          .returning();
        if (inserted) {
          resultingEntries.push(mapBudgetRow(inserted));
        }
      }
    }

    return {
      moved: toMigrate.length,
      deleted,
      entries: resultingEntries,
    };
  });
  return {
    ...result,
    entries: await revealBudgetEntryNotes(result.entries),
  };
}
