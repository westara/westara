import "server-only";

import type { SQL } from "drizzle-orm";
import { and, asc, eq, gt, gte, inArray, lt, ne, sql } from "drizzle-orm";

import { excludesFromBudgetTotals } from "@/lib/captain/budget/budget-categories-shared";
import { revealBudgetEntryNotes } from "@/lib/captain/budget/budget-entry-notes-crypto";
import {
  budgetActualsVisibleClause,
  budgetTransactionCreatedAtExactSql,
} from "@/lib/captain/budget/budget-transactions-visibility";
import { evidenceBookingsByContractIds } from "@/lib/captain/contracts/contracts-bookings";
import { mapContractRows } from "@/lib/captain/contracts/contracts-map";
import {
  revealBudgetTransactionRows,
  revealRowsAccountBookFields,
} from "@/lib/captain/crypto/household-envelope";
import {
  decodeMcpAfterCursor,
  encodeMcpRulesAfterCursor,
  encodeMcpTransactionsAfterCursor,
  type McpTransactionsAfterCursor,
  mcpAfterCursorInvalid,
} from "@/lib/captain/mcp/mcp-after-cursor-shared";
import {
  collectMcpShownPage,
  type McpArt9Projection,
  type McpBudgetLine,
  mcpArt9ResponseNote,
  mcpTextHitsArt9,
  mcpUnreadableBookField,
  projectMcpBudgetRules,
  projectMcpBudgetSummary,
  projectMcpContracts,
  projectMcpTransactions,
} from "@/lib/captain/mcp/mcp-art9-mask-shared";
import {
  type McpHouseholdBookingScope,
  mcpBlockedSourceClause,
  mcpBookingDateClause,
  mcpBookingNewestFirstOrder,
  mcpBookingOwnedByActor,
  mcpVisibleAccountClause,
  mcpVisibleBookingClause,
} from "@/lib/captain/mcp/mcp-data-filters";
import { mcpLatestBookingDate } from "@/lib/captain/mcp/mcp-money-shared";
import { mcpTransactionMatchesQuery } from "@/lib/captain/mcp/mcp-roadmap-shared";
import {
  MCP_TOOL_ROW_CAP,
  mcpSummaryPeriod,
} from "@/lib/captain/mcp/mcp-shared";
import {
  accounts,
  budgetEntries,
  budgetRules,
  budgetTransactions,
  householdContracts,
} from "@/lib/db/domain-schema";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

/**
 * MCP read tools.
 *
 * Every query runs through the household ledger scope, so a captain only ever
 * sees their own books and the shared household books they are a member of.
 * The connector then applies its own narrower rules on top:
 *
 *  - Only listed Actuals, same as the app list (`budgetActualsVisibleClause`):
 *    no cleared hashed twins, no split identity rows, no depot accounts.
 *  - Aggregates (summary, spending) leave out own-account transfers, same as
 *    the app's Istwerte (`excludesFromBudgetTotals`). Lists keep them.
 *  - BANKSapi-sourced rows are excluded.
 *  - Partner-attributed accounts are excluded.
 *  - Art. 9 category, payee, memo and contract name are dropped unless this
 *    token's Art. 9 consent is on and the row is the holder's own account.
 *    Joint stays dropped. Rules and contracts stay dropped. Dropped amounts
 *    are in no total, bucket or count. Page limits and `truncated` apply
 *    after that drop, so a hidden booking cannot fill the page.
 *  - IBAN-like tokens are masked.
 *  - Payee is the counterparty headline, or "Unknown". At most 80 characters.
 *    SEPA EREF+/MREF+/CRED+/SVWZ+/ABWA+ and the remittance after them are dropped.
 */

export type McpToolContext = {
  userId: string;
  /** The captain's own books plus the shared household books. */
  personFilter: HouseholdPersonFilter;
  /**
   * Effective Art. 9 consent for this token. Unmasks own accounts only.
   * Never copied into the tool JSON.
   */
  includeArt9: boolean;
  /** Captain UI locale. The note is German only when this starts with `de`. */
  locale?: string | null;
};

function art9Options(context: McpToolContext): McpArt9Projection {
  return { unmaskOwn: context.includeArt9, locale: context.locale };
}

export type McpTransactionRow = {
  date: string;
  payee: string;
  amount: number;
  flow: string;
  category: string;
  accountName: string | null;
  accountLast4: string | null;
};

export type McpBudgetSummary = {
  year: number;
  month: number | null;
  totals: {
    planned: number;
    actual: number;
    variance: number;
  };
  byCategory: Array<{
    category: string;
    flow: string;
    planned: number;
    actual: number;
    variance: number;
  }>;
  /** Actual lines that are shown. Masked lines are not counted. */
  rowCount: number;
  note: string;
  /**
   * Internal booking-date clock source for the money meta namespace only.
   * Stripped from the business payload before tools/call content (addendum §1.1).
   */
  latestBookingDate?: string | null;
};

export type McpTransactionPage = {
  rows: McpTransactionRow[];
  note: string;
  truncated: boolean;
  /** Shown rows on this page. Masked rows are not counted. */
  total: number;
  /**
   * Opaque cursor for the next page when `truncated` is true.
   * Omitted when there is no next page so callers that skip `after`
   * and fit in one page keep the pre-Card-B JSON shape.
   */
  nextAfter?: string;
};

export type McpBudgetRule = {
  id: string;
  category: string;
  flow: string;
  payeeContains: string;
  amountMin: number | null;
  amountMax: number | null;
};

export type McpContract = {
  id: string;
  displayName: string;
  category: string | null;
  cadence: string;
  lastAmount: number | null;
  currency: string;
  status: string;
  nextRenewal: string | null;
  noticeBy: string | null;
};

/**
 * Bookings on an account the connector may not read are left out.
 * The account test is `mcpVisibleAccountClause`: own accounts, plus another
 * member's account only when its label is joint. The booking's `user_id`
 * stays on `filterUserIds`.
 */
function allowedAccountTransactionClause(scope: McpHouseholdBookingScope): SQL {
  return sql`(${budgetTransactions.accountId} IS NULL OR ${budgetTransactions.accountId} IN (SELECT ${accounts.id} FROM ${accounts} WHERE ${mcpVisibleAccountClause(scope)}))`;
}

/**
 * `get_budget_summary` — planned vs actual per category for a period.
 *
 * Planned comes from the budget entries (the captain's plan). Actual is
 * summed from the transactions table rather than from the entry rollup, so
 * blocked-source rows never inflate a total.
 */
export async function mcpGetBudgetSummary(
  context: McpToolContext,
  input: { year: number; month?: number | null },
): Promise<McpBudgetSummary> {
  const scope = await resolveHouseholdLedgerScope(
    context.userId,
    context.personFilter,
  );
  if (scope.filterUserIds.length === 0) {
    return {
      year: input.year,
      month: input.month ?? null,
      totals: { planned: 0, actual: 0, variance: 0 },
      byCategory: [],
      rowCount: 0,
      note: mcpArt9ResponseNote(art9Options(context)),
      latestBookingDate: null,
    };
  }

  const { from, to } = mcpSummaryPeriod(input.year, input.month ?? null);
  const accountScope: McpHouseholdBookingScope = {
    actorUserId: scope.actorUserId,
    householdId: scope.householdId,
    memberUserIds: scope.memberUserIds,
  };

  return withHouseholdLedgerDb(scope, async (db) => {
    // The plan and the actuals are independent reads. Actuals carry the
    // payee and the memo so a safe category cannot hide an Art. 9 booking.
    const [plannedRows, actualRowsAll] = await Promise.all([
      db
        .select({
          userId: budgetEntries.userId,
          category: budgetEntries.category,
          flow: budgetEntries.flow,
          planned: budgetEntries.planned,
          notes: budgetEntries.notes,
        })
        .from(budgetEntries)
        .where(
          and(
            sql`${budgetEntries.userId} IN ${scope.filterUserIds}`,
            eq(budgetEntries.year, input.year),
            input.month != null
              ? eq(budgetEntries.month, input.month)
              : sql`${budgetEntries.month} >= 1`,
          ),
        ),
      db
        .select({
          category: budgetTransactions.category,
          flow: budgetTransactions.flow,
          amount: budgetTransactions.amount,
          payee: budgetTransactions.payee,
          bankPayee: budgetTransactions.bankPayee,
          notes: budgetTransactions.notes,
          importNote: budgetTransactions.importNote,
          accountId: budgetTransactions.accountId,
          userId: budgetTransactions.userId,
          date: budgetTransactions.date,
        })
        .from(budgetTransactions)
        .where(
          and(
            sql`${budgetTransactions.userId} IN ${scope.filterUserIds}`,
            gte(budgetTransactions.date, from),
            // `to` is the first day of the next period, so it is exclusive.
            lt(budgetTransactions.date, to),
            budgetActualsVisibleClause(),
            mcpBlockedSourceClause(),
            allowedAccountTransactionClause(accountScope),
          ),
        ),
    ]);
    // Own-account transfers move money between the captain's accounts. The
    // app's Istwerte leave them out of every total; so does this summary.
    const actualRows = actualRowsAll.filter(
      (row) => !excludesFromBudgetTotals(row),
    );

    const accountIds = [
      ...new Set(
        actualRows.flatMap((row) => (row.accountId ? [row.accountId] : [])),
      ),
    ];
    const accountRows =
      accountIds.length === 0
        ? []
        : await db
            .select({
              id: accounts.id,
              name: accounts.name,
              householdId: accounts.householdId,
              userId: accounts.userId,
              attribution: accounts.attribution,
            })
            .from(accounts)
            .where(
              and(
                mcpVisibleAccountClause(accountScope),
                inArray(accounts.id, accountIds),
              ),
            );
    const revealedAccounts = await revealRowsAccountBookFields(accountRows);
    const rawAccountName = new Map(
      accountRows.map((row) => [row.id, row.name]),
    );
    const accountNameById = new Map(
      revealedAccounts.map((row) => [row.id, row.name]),
    );
    const accountOwnerById = new Map(
      revealedAccounts.map((row) => [
        row.id,
        { userId: row.userId, attribution: row.attribution },
      ]),
    );

    const revealedActuals = await revealBudgetTransactionRows(actualRows);
    const revealedPlanned = await revealBudgetEntryNotes(plannedRows);
    const lines: McpBudgetLine[] = [
      ...revealedPlanned.map((row, index) => ({
        category: row.category,
        flow: row.flow,
        planned: Number(row.planned ?? 0),
        notes: row.notes,
        forceMask: mcpUnreadableBookField(plannedRows[index]?.notes, row.notes),
      })),
      ...revealedActuals.map((row, index) => {
        const raw = actualRows[index];
        const accountName = row.accountId
          ? (accountNameById.get(row.accountId) ?? null)
          : null;
        const owner = row.accountId
          ? accountOwnerById.get(row.accountId)
          : undefined;
        return {
          category: row.category,
          flow: row.flow,
          actual: Number(row.amount ?? 0),
          payee: row.payee,
          notes: row.notes,
          bankPayee: row.bankPayee,
          importNote: raw?.importNote ?? null,
          accountName,
          ownedByActor: mcpBookingOwnedByActor({
            actorUserId: scope.actorUserId,
            bookingUserId: raw?.userId ?? "",
            accountId: row.accountId,
            accountUserId: owner?.userId ?? null,
            accountAttribution: owner?.attribution ?? null,
          }),
          forceMask:
            mcpUnreadableBookField(raw?.payee, row.payee) ||
            mcpUnreadableBookField(raw?.notes, row.notes) ||
            mcpUnreadableBookField(raw?.bankPayee, row.bankPayee) ||
            mcpUnreadableBookField(
              row.accountId ? rawAccountName.get(row.accountId) : null,
              accountName,
            ),
        };
      }),
    ];
    const summary = projectMcpBudgetSummary(lines, art9Options(context));

    const latestBookingDate = mcpLatestBookingDate(
      revealedActuals.flatMap((row, index) => {
        const raw = actualRows[index];
        const accountName = row.accountId
          ? (accountNameById.get(row.accountId) ?? null)
          : null;
        const forceMask =
          mcpUnreadableBookField(raw?.payee, row.payee) ||
          mcpUnreadableBookField(raw?.notes, row.notes) ||
          mcpUnreadableBookField(raw?.bankPayee, row.bankPayee) ||
          mcpUnreadableBookField(
            row.accountId ? rawAccountName.get(row.accountId) : null,
            accountName,
          );
        // Masked bookings are not disclosable dates.
        if (forceMask && !context.includeArt9) return [];
        return raw?.date != null ? [String(raw.date)] : [];
      }),
    );

    return {
      year: input.year,
      month: input.month ?? null,
      totals: summary.totals,
      byCategory: summary.byCategory,
      rowCount: summary.rowCount,
      note: summary.note,
      latestBookingDate,
    };
  });
}

/**
 * `list_transactions` — actuals in a caller-supplied date window, capped.
 *
 * Reads `budget_transactions` (budget bookings), not portfolio `transactions`.
 * The window is inclusive on the booking date. Rows are newest booking date
 * first (stable id tie-break). The set is the token holder's own accounts plus
 * another member's account only when that account is joint. A bank link on a
 * private or unassigned account is not a share. Household membership stays in
 * the read so a joint account owned by the member who connected the bank is
 * included.
 *
 * There is no default cutoff. `from` and `to` apply only when the caller
 * sends them. Omit both and the newest rows come back, up to the limit.
 * Masked rows are removed before that limit. `truncated` is true only when
 * another shown row exists past it.
 *
 * Card B: optional opaque `after` continues the newest-first order with no
 * duplicates. Omit `after` for the legacy first page (same rows / note /
 * truncated / total). When `truncated` is true, `nextAfter` seals the next
 * page cursor.
 */
export async function mcpListTransactions(
  context: McpToolContext,
  input: {
    from?: string | null;
    to?: string | null;
    category?: string | null;
    limit?: number | null;
    /** Free-text match on payee, category, or account name. */
    query?: string | null;
    /** Opaque Card B cursor from a prior `nextAfter`. */
    after?: string | null;
  },
): Promise<McpTransactionPage> {
  if (mcpAfterCursorInvalid(input.after, "list_transactions")) {
    throw new Error("Invalid after cursor");
  }
  const afterCursor = decodeMcpAfterCursor(
    input.after,
    "list_transactions",
  ) as McpTransactionsAfterCursor | null;

  // A filter on an Art. 9 category would isolate those bookings when the
  // mask is on. Return no rows. With own-account consent the projection
  // keeps own hits and still drops joint hits.
  if (
    ((input.category && mcpTextHitsArt9(input.category)) ||
      (input.query && mcpTextHitsArt9(input.query))) &&
    !context.includeArt9
  ) {
    return {
      rows: [],
      note: mcpArt9ResponseNote(art9Options(context)),
      truncated: false,
      total: 0,
    };
  }

  // Household membership. `context.personFilter` is Me, which would hide a
  // joint account owned by the member who connected the bank. Private and
  // unassigned accounts of another member stay out in the booking clause.
  const scope = await resolveHouseholdLedgerScope(context.userId, {
    kind: "all",
  });
  if (scope.filterUserIds.length === 0) {
    return {
      rows: [],
      note: mcpArt9ResponseNote(art9Options(context)),
      truncated: false,
      total: 0,
    };
  }

  const bookingScope: McpHouseholdBookingScope = {
    actorUserId: scope.actorUserId,
    householdId: scope.householdId,
    memberUserIds: scope.filterUserIds,
  };
  const limit = Math.min(MCP_TOOL_ROW_CAP, Math.max(1, input.limit ?? 50));

  return withHouseholdLedgerDb(scope, async (db) => {
    const accountRows = await db
      .select({
        id: accounts.id,
        name: accounts.name,
        last4: accounts.ibanLast4,
        householdId: accounts.householdId,
        userId: accounts.userId,
        attribution: accounts.attribution,
      })
      .from(accounts)
      .where(mcpVisibleAccountClause(bookingScope));
    // Account names can sit in the household envelope. Decrypt before they
    // leave — the ciphertext is not a payload an AI client can read.
    const revealedAccounts = await revealRowsAccountBookFields(accountRows);
    const rawAccountName = new Map(
      accountRows.map((row) => [row.id, row.name]),
    );
    const accountById = new Map(
      revealedAccounts.map((row) => [
        row.id,
        {
          name: row.name,
          last4: row.last4,
          userId: row.userId,
          attribution: row.attribution,
        },
      ]),
    );

    const baseConditions: SQL[] = [
      mcpVisibleBookingClause(bookingScope),
      budgetActualsVisibleClause(),
      mcpBlockedSourceClause(),
    ];
    const dates = mcpBookingDateClause(input.from, input.to);
    if (dates) baseConditions.push(dates);
    if (input.category) {
      baseConditions.push(eq(budgetTransactions.category, input.category));
    }

    const keysetBefore = (cursor: McpTransactionsAfterCursor): SQL => sql`(
      ${budgetTransactions.date} < ${cursor.date}
      OR (
        ${budgetTransactions.date} = ${cursor.date}
        AND ${budgetTransactions.createdAt} < ${cursor.createdAt}::timestamptz
      )
      OR (
        ${budgetTransactions.date} = ${cursor.date}
        AND ${budgetTransactions.createdAt} = ${cursor.createdAt}::timestamptz
        AND ${budgetTransactions.id} < ${cursor.id}::uuid
      )
    )`;

    // Keyset walks forward by mutating the bound when `after` is set.
    let keyset = afterCursor;
    const collected = await collectMcpShownPage({
      limit,
      batchSize: MCP_TOOL_ROW_CAP,
      reportTruncation: true,
      fetchBatch: (offset, batchSize) => {
        const batchConditions = [...baseConditions];
        if (keyset) batchConditions.push(keysetBefore(keyset));
        const query = db
          .select({
            id: budgetTransactions.id,
            // Microseconds. A `Date` keeps ms only and the keyset would skip
            // same-insert siblings on the boundary date.
            createdAt: budgetTransactionCreatedAtExactSql(),
            date: budgetTransactions.date,
            payee: budgetTransactions.payee,
            bankPayee: budgetTransactions.bankPayee,
            notes: budgetTransactions.notes,
            importNote: budgetTransactions.importNote,
            amount: budgetTransactions.amount,
            flow: budgetTransactions.flow,
            category: budgetTransactions.category,
            accountId: budgetTransactions.accountId,
            userId: budgetTransactions.userId,
          })
          .from(budgetTransactions)
          .where(and(...batchConditions))
          .orderBy(...mcpBookingNewestFirstOrder())
          .limit(batchSize);
        return query.offset(keyset ? 0 : offset).then((rows) => {
          if (rows.length > 0 && keyset) {
            const last = rows[rows.length - 1];
            if (!last) return rows;
            keyset = {
              tool: "list_transactions",
              id: last.id,
              date: String(last.date),
              createdAt: String(last.createdAt),
            };
          }
          return rows;
        });
      },
      project: async (batch) => {
        const revealed = await revealBudgetTransactionRows(
          batch.map((row) => ({ ...row, date: String(row.date) })),
        );
        const projected = projectMcpTransactions(
          revealed.map((row, index) => {
            const account = row.accountId
              ? accountById.get(row.accountId)
              : undefined;
            const raw = batch[index];
            const createdAt =
              raw?.createdAt != null ? String(raw.createdAt) : undefined;
            return {
              id: raw?.id,
              createdAt,
              date: String(row.date),
              payee: row.payee,
              notes: row.notes,
              bankPayee: row.bankPayee,
              amount: Number(row.amount ?? 0),
              flow: row.flow,
              category: row.category,
              accountName: account?.name ?? null,
              accountLast4: account?.last4 ?? null,
              importNote: row.importNote,
              ownedByActor: mcpBookingOwnedByActor({
                actorUserId: bookingScope.actorUserId,
                bookingUserId: raw?.userId ?? row.userId,
                accountId: row.accountId,
                accountUserId: account?.userId ?? null,
                accountAttribution: account?.attribution ?? null,
              }),
              forceMask:
                mcpUnreadableBookField(raw?.payee, row.payee) ||
                mcpUnreadableBookField(raw?.notes, row.notes) ||
                mcpUnreadableBookField(raw?.bankPayee, row.bankPayee) ||
                mcpUnreadableBookField(
                  row.accountId ? rawAccountName.get(row.accountId) : null,
                  account?.name ?? null,
                ),
            };
          }),
          art9Options(context),
        ).rows;
        const query = input.query?.trim();
        if (!query) return projected;
        return projected.filter((row) =>
          mcpTransactionMatchesQuery(row, query),
        );
      },
    });

    const publicRows: McpTransactionRow[] = collected.rows.map((row) => ({
      date: row.date,
      payee: row.payee,
      amount: row.amount,
      flow: row.flow,
      category: row.category,
      accountName: row.accountName,
      accountLast4: row.accountLast4,
    }));

    const page: McpTransactionPage = {
      rows: publicRows,
      note: mcpArt9ResponseNote(art9Options(context)),
      truncated: collected.truncated,
      total: publicRows.length,
    };
    if (collected.truncated) {
      const last = collected.rows[collected.rows.length - 1];
      if (last?.id && last.createdAt) {
        page.nextAfter = encodeMcpTransactionsAfterCursor({
          id: last.id,
          date: last.date,
          createdAt: last.createdAt,
        });
      }
    }
    return page;
  });
}

/**
 * `list_budget_rules` — the captain's categorization rules.
 *
 * The cap counts shown rules. A masked rule does not consume it and is not
 * part of `total`. `total` is every shown rule (from the cursor onward when
 * `after` is set). `truncated` is true when that count runs past the cap.
 *
 * Card B: optional opaque `after` continues id-ascending order with no
 * duplicates. Page size stays 200. Omit `after` for the legacy first page.
 */
export async function mcpListBudgetRules(
  context: McpToolContext,
  input: { after?: string | null } = {},
): Promise<{
  rules: McpBudgetRule[];
  note: string;
  truncated: boolean;
  /** Every shown rule from the cursor. Masked rules are not counted. */
  total: number;
  nextAfter?: string;
}> {
  if (mcpAfterCursorInvalid(input.after, "list_budget_rules")) {
    throw new Error("Invalid after cursor");
  }
  const afterCursor = decodeMcpAfterCursor(input.after, "list_budget_rules");
  const afterId = afterCursor?.id ?? null;

  const scope = await resolveHouseholdLedgerScope(
    context.userId,
    context.personFilter,
  );
  if (scope.filterUserIds.length === 0) {
    return {
      rules: [],
      note: mcpArt9ResponseNote(art9Options(context)),
      truncated: false,
      total: 0,
    };
  }

  return withHouseholdLedgerDb(scope, async (db) => {
    let keysetId = afterId;
    const collected = await collectMcpShownPage({
      limit: MCP_TOOL_ROW_CAP,
      batchSize: MCP_TOOL_ROW_CAP,
      reportTruncation: true,
      countAllShown: true,
      fetchBatch: (offset, batchSize) => {
        const filters = [sql`${budgetRules.userId} IN ${scope.filterUserIds}`];
        if (keysetId) {
          filters.push(gt(budgetRules.id, keysetId));
        }
        const query = db
          .select({
            id: budgetRules.id,
            category: budgetRules.category,
            flow: budgetRules.flow,
            payeeContains: budgetRules.payeeContains,
            displayPayee: budgetRules.displayPayee,
            amountMin: budgetRules.amountMin,
            amountMax: budgetRules.amountMax,
          })
          .from(budgetRules)
          .where(and(...filters))
          .orderBy(asc(budgetRules.id))
          .limit(batchSize);
        return query.offset(afterId ? 0 : offset).then((rows) => {
          if (rows.length > 0 && afterId) {
            keysetId = rows[rows.length - 1]?.id ?? keysetId;
          }
          return rows;
        });
      },
      project: (rows) =>
        projectMcpBudgetRules(
          rows.map((row) => ({
            id: row.id,
            category: row.category,
            flow: row.flow,
            payeeContains: row.payeeContains,
            displayPayee: row.displayPayee,
            amountMin: row.amountMin != null ? Number(row.amountMin) : null,
            amountMax: row.amountMax != null ? Number(row.amountMax) : null,
          })),
          art9Options(context),
        ).rules,
    });

    const page: {
      rules: McpBudgetRule[];
      note: string;
      truncated: boolean;
      total: number;
      nextAfter?: string;
    } = {
      rules: collected.rows,
      note: mcpArt9ResponseNote(art9Options(context)),
      truncated: collected.truncated,
      total: collected.total,
    };
    if (collected.truncated && collected.rows.length > 0) {
      const lastId = collected.rows[collected.rows.length - 1]?.id;
      if (lastId) page.nextAfter = encodeMcpRulesAfterCursor(lastId);
    }
    return page;
  });
}

/**
 * `list_contracts` — recurring obligations.
 *
 * Contracts have no account attribution. The route passes Me, so this read
 * stays on the token holder's own rows and does not open another member's book.
 *
 * The cap counts shown contracts. A masked contract does not consume it
 * and is not part of `total`.
 */
export async function mcpListContracts(context: McpToolContext): Promise<{
  contracts: McpContract[];
  note: string;
  /** Shown contracts. Masked contracts are not counted. */
  total: number;
}> {
  const scope = await resolveHouseholdLedgerScope(
    context.userId,
    context.personFilter,
  );
  if (scope.filterUserIds.length === 0) {
    return {
      contracts: [],
      note: mcpArt9ResponseNote(art9Options(context)),
      total: 0,
    };
  }

  return withHouseholdLedgerDb(scope, async (db) => {
    const collected = await collectMcpShownPage({
      limit: MCP_TOOL_ROW_CAP,
      batchSize: MCP_TOOL_ROW_CAP,
      reportTruncation: false,
      fetchBatch: (offset, batchSize) =>
        db
          .select()
          .from(householdContracts)
          .where(
            and(
              sql`${householdContracts.userId} IN ${scope.filterUserIds}`,
              ne(householdContracts.status, "rejected"),
            ),
          )
          .orderBy(asc(householdContracts.id))
          .limit(batchSize)
          .offset(offset),
      project: async (rows) => {
        // Same serializer as the in-app list. Renewal stays typed; an empty
        // one becomes the next debit the contracts view computes.
        const evidence = await evidenceBookingsByContractIds(
          db,
          rows.map((row) => row.id),
        );
        const mapped = await mapContractRows([...rows], evidence);
        const todayIso = new Date().toISOString().slice(0, 10);
        return projectMcpContracts(
          mapped.map((row, index) => {
            const raw = rows[index];
            return {
              id: row.id,
              displayName: row.displayName,
              category: row.category,
              notes: row.notes,
              kind: row.kind,
              forceMask:
                mcpUnreadableBookField(raw?.displayName, row.displayName) ||
                mcpUnreadableBookField(raw?.notes, row.notes),
              cadence: row.cadence,
              lastAmount: row.lastAmount,
              currency: row.currency,
              status: row.status,
              nextRenewal: row.nextRenewal,
              noticeBy: row.noticeBy,
              evidenceBookings: row.evidenceBookings.map((booking) => ({
                date: booking.date,
                amount: booking.amount,
              })),
              todayIso,
            };
          }),
          art9Options(context),
        ).contracts;
      },
    });

    return {
      contracts: collected.rows,
      note: mcpArt9ResponseNote(art9Options(context)),
      total: collected.rows.length,
    };
  });
}
