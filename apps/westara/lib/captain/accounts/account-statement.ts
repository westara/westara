import "server-only";

import { and, asc, eq, isNull, or, sql } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { maskIban } from "@/lib/captain/accounts/account-iban-shared";
import {
  ACCOUNT_STATEMENT_MAX_LINES,
  type AccountStatementDocument,
  type AccountStatementImportedRow,
  type AccountStatementLineInput,
  accountStatementClampDate,
  accountStatementLineText,
  accountStatementPeriodIssue,
  accountStatementPresentation,
  buildAccountStatementBook,
  pickImportedStatementClosing,
} from "@/lib/captain/accounts/account-statement-shared";
import { budgetTxNum } from "@/lib/captain/budget/budget-transactions-map-shared";
import { countsTowardStatementClause } from "@/lib/captain/budget/budget-transactions-rollup";
import {
  revealBudgetTransactionRows,
  revealRowsAccountBookFields,
} from "@/lib/captain/crypto/household-envelope";
import { getCaptainProfile } from "@/lib/captain/profile";
import { calendarDayYmdInTimeZone } from "@/lib/captain/profile/timezone-shared";
import {
  accountStatements,
  accounts,
  budgetTransactions,
  holdings,
} from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import { logger } from "@/lib/logger";

const signedAmount = sql`case
  when ${budgetTransactions.flow} = 'income' then ${budgetTransactions.amount}
  when ${budgetTransactions.flow} = 'expense' then -${budgetTransactions.amount}
  else ${budgetTransactions.amount}
end`;

function statementLineFilter(userIds: readonly string[], accountId: string) {
  return and(
    ledgerUserIdPredicate(budgetTransactions.userId, userIds),
    eq(budgetTransactions.accountId, accountId),
    countsTowardStatementClause(),
    or(
      eq(budgetTransactions.cleared, false),
      isNull(budgetTransactions.importHash),
    ),
  );
}

async function captainStatementContext(actorUserId: string): Promise<{
  captainName: string | null;
  today: string;
}> {
  try {
    const profile = await getCaptainProfile(actorUserId);
    const name = profile.displayName.trim();
    return {
      captainName: name.length > 0 ? name : null,
      today: calendarDayYmdInTimeZone(profile.timezone),
    };
  } catch (error) {
    logger.warn("account.statement.profile", {
      userId: actorUserId,
      message: error instanceof Error ? error.message : "profile",
    });
    return {
      captainName: null,
      today: calendarDayYmdInTimeZone("Europe/Berlin"),
    };
  }
}

/**
 * Book statement for one cash, loan, or leftover-other Konto.
 * Balances are the Istwerte book. A cash snapshot is only a compare note.
 */
export async function getAccountStatement(input: {
  actorUserId: string;
  accountId: string;
  periodStart: string;
  periodEnd: string;
}): Promise<AccountStatementDocument> {
  const scope = await resolveHouseholdLedgerScope(input.actorUserId, {
    kind: "all",
  });
  if (scope.filterUserIds.length === 0) {
    throw new DomainError("ACCOUNT_NOT_FOUND", {
      message: "Account not found.",
      httpStatus: 404,
    });
  }

  const context = await captainStatementContext(input.actorUserId);
  const periodEnd = accountStatementClampDate(input.periodEnd, context.today);
  const periodStart = accountStatementClampDate(
    input.periodStart,
    context.today,
  );
  if (accountStatementPeriodIssue(periodStart, periodEnd)) {
    throw new DomainError("INVALID_DATE", {
      message: "Invalid statement period.",
      httpStatus: 400,
    });
  }

  return withHouseholdLedgerDb(scope, async (db) => {
    const userIds = scope.filterUserIds;
    const [account] = await db
      .select({
        id: accounts.id,
        name: accounts.name,
        slug: accounts.slug,
        accountType: accounts.accountType,
        nativeCurrency: accounts.nativeCurrency,
        institutionName: accounts.institutionName,
        iban: accounts.iban,
        ibanLast4: accounts.ibanLast4,
        householdId: accounts.householdId,
        remainingPrincipal: accounts.remainingPrincipal,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, input.accountId),
          ledgerUserIdPredicate(accounts.userId, userIds),
        ),
      )
      .limit(1);
    if (!account) {
      throw new DomainError("ACCOUNT_NOT_FOUND", {
        message: "Account not found.",
        httpStatus: 404,
      });
    }
    const presentation = accountStatementPresentation(account.accountType);
    if (!presentation) {
      throw new DomainError("STATEMENT_UNSUPPORTED", {
        message: "This account has no booking statement.",
        httpStatus: 400,
      });
    }

    const [revealed] = await revealRowsAccountBookFields([account]);
    const currency =
      (revealed?.nativeCurrency ?? "EUR").trim().toUpperCase() || "EUR";
    const lineWhere = statementLineFilter(userIds, account.id);
    const [agg] = await db
      .select({
        before: sql<string>`coalesce(sum(${signedAmount}) filter (where ${budgetTransactions.date} < ${periodStart}), 0)`,
        periodCount: sql<number>`count(*) filter (where ${budgetTransactions.date} >= ${periodStart} and ${budgetTransactions.date} <= ${periodEnd})::int`,
      })
      .from(budgetTransactions)
      .where(lineWhere);
    const periodCount = Number(agg?.periodCount ?? 0);
    if (periodCount > ACCOUNT_STATEMENT_MAX_LINES) {
      throw new DomainError("STATEMENT_TOO_LONG", {
        message: "Statement period has too many bookings.",
        httpStatus: 400,
      });
    }

    const storedRows =
      periodCount === 0
        ? []
        : await db
            .select({
              date: budgetTransactions.date,
              payee: budgetTransactions.payee,
              notes: budgetTransactions.notes,
              amount: budgetTransactions.amount,
              flow: budgetTransactions.flow,
              accountId: budgetTransactions.accountId,
            })
            .from(budgetTransactions)
            .where(
              and(
                lineWhere,
                sql`${budgetTransactions.date} >= ${periodStart}`,
                sql`${budgetTransactions.date} <= ${periodEnd}`,
              ),
            )
            .orderBy(
              asc(budgetTransactions.date),
              asc(budgetTransactions.createdAt),
              asc(budgetTransactions.id),
            );

    const revealedRows = await revealBudgetTransactionRows(storedRows);
    const lines: AccountStatementLineInput[] = revealedRows.map((row) => {
      const amount = Math.abs(budgetTxNum(row.amount) ?? 0);
      const signed =
        row.flow === "income"
          ? amount
          : row.flow === "expense"
            ? -amount
            : amount;
      return {
        date: String(row.date).slice(0, 10),
        text: accountStatementLineText({
          payee: row.payee,
          notes: row.notes,
        }),
        signedAmount: signed,
      };
    });

    const [snapshotRow] = await db
      .select({
        qty: sql<string>`coalesce(sum(${holdings.quantity}), 0)`,
        n: sql<number>`count(*)::int`,
      })
      .from(holdings)
      .where(
        and(
          eq(holdings.accountId, account.id),
          ledgerUserIdPredicate(holdings.userId, userIds),
          eq(holdings.assetClass, "cash"),
          sql`upper(${holdings.symbol}) = ${currency}`,
        ),
      );
    const snapshotCount = Number(snapshotRow?.n ?? 0);
    const snapshotBalance =
      snapshotCount > 0 ? budgetTxNum(snapshotRow?.qty) : null;

    const importedStored = await db
      .select({
        periodStart: accountStatements.periodStart,
        periodEnd: accountStatements.periodEnd,
        closingBalance: accountStatements.closingBalance,
        currency: accountStatements.currency,
      })
      .from(accountStatements)
      .where(
        and(
          eq(accountStatements.accountId, account.id),
          ledgerUserIdPredicate(accountStatements.userId, userIds),
        ),
      )
      .orderBy(asc(accountStatements.createdAt));
    const importedRows: AccountStatementImportedRow[] = importedStored.map(
      (row) => ({
        periodStart: row.periodStart ? String(row.periodStart) : null,
        periodEnd: row.periodEnd ? String(row.periodEnd) : null,
        closingBalance: budgetTxNum(row.closingBalance),
        currency: row.currency,
      }),
    );
    // Newest exact match wins. The query is oldest-first, so reverse.
    importedRows.reverse();

    const book = buildAccountStatementBook({
      presentation,
      bookBefore: budgetTxNum(agg?.before) ?? 0,
      lines,
      snapshotBalance,
      asOf: context.today,
      periodEnd,
      importedClosing: pickImportedStatementClosing(
        periodStart,
        periodEnd,
        currency,
        importedRows,
      ),
    });
    const principal = budgetTxNum(revealed?.remainingPrincipal);
    const masked =
      maskIban(revealed?.iban) ??
      (account.ibanLast4 ? `···· ${account.ibanLast4}` : null);

    return {
      accountId: account.id,
      accountName: (revealed?.name ?? account.name).trim() || account.name,
      accountSlug: account.slug,
      currency,
      institutionName: account.institutionName?.trim() || null,
      ibanMasked: masked,
      captainName: context.captainName,
      periodStart,
      periodEnd,
      presentation,
      opening: book.opening,
      closing: book.closing,
      inflow: book.inflow,
      outflow: book.outflow,
      net: book.net,
      rows: book.rows,
      snapshotDiffers: book.snapshotDiffers,
      importedClosingDiffers: book.importedClosingDiffers,
      loanPrincipal:
        presentation === "activity" && principal != null && principal >= 0
          ? principal
          : null,
    };
  });
}
