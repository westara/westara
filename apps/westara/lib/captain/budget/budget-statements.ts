import "server-only";

import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { ibanLast4 } from "@/lib/captain/accounts/account-iban-shared";
import type { StatementIntegrityStatus } from "@/lib/captain/budget/budget-statement-integrity-shared";
import { recheckStatementGaps } from "@/lib/captain/budget/budget-statement-recheck";
import type {
  AccountStatementCreateInput,
  AccountStatementRow,
  AccountStatementSource,
} from "@/lib/captain/budget/budget-statement-shared";
import {
  isAccountStatementSource,
  isStatementIntegrityStatus,
} from "@/lib/captain/budget/budget-statement-shared";
import { revealRowsBookIban } from "@/lib/captain/crypto/household-envelope";
import { accountStatements, accounts } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapStatementRow(row: {
  id: string;
  accountId: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  openingBalance: string | number | null;
  closingBalance: string | number | null;
  currency: string;
  source: string;
  integrityStatus: string;
  integrityDelta: string | number;
  signedTxSum: string | number | null;
  txCount: number;
  iban: string | null;
  multiStatement: boolean;
  fileLabel: string | null;
  createdAt: Date;
}): AccountStatementRow {
  const source: AccountStatementSource = isAccountStatementSource(row.source)
    ? row.source
    : "manual";
  const integrityStatus: StatementIntegrityStatus = isStatementIntegrityStatus(
    row.integrityStatus,
  )
    ? row.integrityStatus
    : "unknown";

  return {
    id: row.id,
    accountId: row.accountId,
    periodStart: row.periodStart ? String(row.periodStart) : null,
    periodEnd: row.periodEnd ? String(row.periodEnd) : null,
    openingBalance: num(row.openingBalance),
    closingBalance: num(row.closingBalance),
    currency: (row.currency || "EUR").toUpperCase(),
    source,
    integrityStatus,
    integrityDelta: num(row.integrityDelta) ?? 0,
    signedTxSum: num(row.signedTxSum),
    txCount: row.txCount ?? 0,
    iban: row.iban,
    multiStatement: row.multiStatement ?? false,
    fileLabel: row.fileLabel,
    createdAt: row.createdAt.toISOString(),
  };
}

function normalizeCreateInput(input: AccountStatementCreateInput): {
  accountId: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  openingBalance: string | null;
  closingBalance: string | null;
  currency: string;
  source: AccountStatementSource;
  integrityStatus: StatementIntegrityStatus;
  integrityDelta: string;
  signedTxSum: string | null;
  txCount: number;
  iban: string | null;
  multiStatement: boolean;
  fileLabel: string | null;
} {
  const source = isAccountStatementSource(input.source)
    ? input.source
    : "manual";
  const integrityStatus = isStatementIntegrityStatus(input.integrityStatus)
    ? input.integrityStatus
    : "unknown";
  const currency = (input.currency?.trim().toUpperCase() || "EUR").slice(0, 3);
  const periodStart =
    input.periodStart && /^\d{4}-\d{2}-\d{2}$/.test(input.periodStart)
      ? input.periodStart
      : null;
  const periodEnd =
    input.periodEnd && /^\d{4}-\d{2}-\d{2}$/.test(input.periodEnd)
      ? input.periodEnd
      : null;

  return {
    accountId: input.accountId ?? null,
    periodStart,
    periodEnd,
    openingBalance:
      input.openingBalance != null && Number.isFinite(input.openingBalance)
        ? String(input.openingBalance)
        : null,
    closingBalance:
      input.closingBalance != null && Number.isFinite(input.closingBalance)
        ? String(input.closingBalance)
        : null,
    currency,
    source,
    integrityStatus,
    integrityDelta: String(
      Number.isFinite(input.integrityDelta) ? (input.integrityDelta ?? 0) : 0,
    ),
    signedTxSum:
      input.signedTxSum != null && Number.isFinite(input.signedTxSum)
        ? String(input.signedTxSum)
        : null,
    txCount: Math.max(0, Math.floor(input.txCount ?? 0)),
    iban: ibanLast4(input.iban),
    multiStatement: input.multiStatement === true,
    fileLabel: input.fileLabel?.trim().slice(0, 200) || null,
  };
}

/** Insert within an open tenant transaction (e.g. bulk import). */
export async function insertAccountStatementInDb(
  db: CaptainDb,
  userId: string,
  input: AccountStatementCreateInput,
): Promise<AccountStatementRow> {
  const normalized = normalizeCreateInput(input);
  const [row] = await db
    .insert(accountStatements)
    .values({
      userId,
      accountId: normalized.accountId,
      periodStart: normalized.periodStart,
      periodEnd: normalized.periodEnd,
      openingBalance: normalized.openingBalance,
      closingBalance: normalized.closingBalance,
      currency: normalized.currency,
      source: normalized.source,
      integrityStatus: normalized.integrityStatus,
      integrityDelta: normalized.integrityDelta,
      signedTxSum: normalized.signedTxSum,
      txCount: normalized.txCount,
      iban: normalized.iban,
      multiStatement: normalized.multiStatement,
      fileLabel: normalized.fileLabel,
    })
    .returning();

  if (!row) throw new Error("STATEMENT_INSERT_FAILED");
  return mapStatementRow({
    ...row,
    periodStart: row.periodStart ? String(row.periodStart) : null,
    periodEnd: row.periodEnd ? String(row.periodEnd) : null,
  });
}

export async function createAccountStatement(
  actorUserId: string,
  input: AccountStatementCreateInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<AccountStatementRow> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  return withHouseholdLedgerWrite(scope, (db) =>
    insertAccountStatementInDb(db, userId, input),
  );
}

export async function getAccountStatements(
  actorUserId: string,
  options?: {
    year?: number;
    month?: number;
    accountId?: string;
    limit?: number;
  },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<AccountStatementRow[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  const limit = Math.min(50, Math.max(1, options?.limit ?? 20));

  return withHouseholdLedgerDb(scope, async (db) => {
    const conditions = [
      ledgerUserIdPredicate(accountStatements.userId, scope.filterUserIds),
    ];

    if (options?.accountId) {
      conditions.push(eq(accountStatements.accountId, options.accountId));
    }

    if (options?.year != null) {
      const y = options.year;
      if (options.month != null) {
        const m = options.month;
        const monthStart = `${y}-${String(m).padStart(2, "0")}-01`;
        const lastDay = new Date(y, m, 0).getDate();
        const monthEnd = `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
        // Overlap: period intersects month, or created in month when no period
        conditions.push(
          sql`(
            (
              ${accountStatements.periodStart} IS NOT NULL
              AND ${accountStatements.periodEnd} IS NOT NULL
              AND ${accountStatements.periodStart} <= ${monthEnd}::date
              AND ${accountStatements.periodEnd} >= ${monthStart}::date
            )
            OR (
              ${accountStatements.periodStart} IS NULL
              AND ${accountStatements.createdAt} >= ${monthStart}::timestamptz
              AND ${accountStatements.createdAt} < (${monthEnd}::date + interval '1 day')
            )
          )`,
        );
      } else {
        const yearStart = `${y}-01-01`;
        const yearEnd = `${y}-12-31`;
        conditions.push(
          sql`(
            (
              ${accountStatements.periodStart} IS NOT NULL
              AND ${accountStatements.periodStart} <= ${yearEnd}::date
              AND coalesce(${accountStatements.periodEnd}, ${accountStatements.periodStart}) >= ${yearStart}::date
            )
            OR (
              ${accountStatements.periodStart} IS NULL
              AND extract(year from ${accountStatements.createdAt}) = ${y}
            )
          )`,
        );
      }
    }

    const rows = await db
      .select({
        statement: accountStatements,
        householdId: accounts.householdId,
      })
      .from(accountStatements)
      .leftJoin(accounts, eq(accounts.id, accountStatements.accountId))
      .where(and(...conditions))
      .orderBy(desc(accountStatements.createdAt))
      .limit(limit);

    const revealed = await revealRowsBookIban(
      rows.map((row) => ({
        householdId: row.householdId,
        iban: row.statement.iban,
      })),
    );

    const mapped = rows.map((row, index) =>
      mapStatementRow({
        ...row.statement,
        iban: revealed[index]?.iban ?? row.statement.iban,
        periodStart: row.statement.periodStart
          ? String(row.statement.periodStart)
          : null,
        periodEnd: row.statement.periodEnd
          ? String(row.statement.periodEnd)
          : null,
      }),
    );
    return recheckStatementGaps(db, scope.filterUserIds, mapped);
  });
}

export async function getLatestAccountStatements(
  actorUserId: string,
  limit = 30,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<AccountStatementRow[]> {
  return getAccountStatements(actorUserId, { limit }, personFilter);
}

/** Latest closing per account — not a global latest-N window. */
export async function getLatestClosingByAccountIds(
  actorUserId: string,
  accountIds: readonly string[],
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<Record<string, number | null>> {
  const ids = [...new Set(accountIds.filter(Boolean))];
  if (ids.length === 0) return {};
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return {};
  return withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select({
        accountId: accountStatements.accountId,
        closingBalance: accountStatements.closingBalance,
      })
      .from(accountStatements)
      .where(
        and(
          ledgerUserIdPredicate(accountStatements.userId, scope.filterUserIds),
          inArray(accountStatements.accountId, ids),
        ),
      )
      .orderBy(desc(accountStatements.createdAt));
    const out: Record<string, number | null> = {};
    for (const row of rows) {
      if (!row.accountId || row.accountId in out) continue;
      out[row.accountId] = num(row.closingBalance);
    }
    return out;
  });
}
