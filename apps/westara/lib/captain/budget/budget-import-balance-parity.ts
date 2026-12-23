import "server-only";

import { and, eq, inArray, max, ne, sql } from "drizzle-orm";
import {
  isManualCashBalanceAccount,
  loadCashWalletBalances,
} from "@/lib/captain/accounts/cash-wallet-balance";
import {
  computeImportBalanceParity,
  type ImportBalanceParityResult,
  type ImportBalanceParityRow,
  importParityStatementGapDelta,
} from "@/lib/captain/budget/budget-import-balance-parity-shared";
import { roundStatementMoney } from "@/lib/captain/budget/budget-statement-integrity-shared";
import type {
  AccountStatementRow,
  BankImportStatementEnvelope,
} from "@/lib/captain/budget/budget-statement-shared";
import { notClearedHashedTwinClause } from "@/lib/captain/budget/budget-transactions-visibility";
import { BOOKING_CASH_EXCLUDED_SPLIT_ROLE } from "@/lib/captain/fleet/booking-cash-fleet-shared";
import { loadEurCashOpeningAsOfByAccount } from "@/lib/captain/fleet/cash-opening-as-of";
import type { CaptainDb } from "@/lib/db";
import {
  accountStatements,
  accounts,
  bankAisConnections,
  budgetTransactions,
} from "@/lib/db/domain-schema";

/**
 * Second statement check, read-only: after a bank import saved, does the
 * balance Westara shows for the account equal the statement closing?
 * Returns null when the save carried no statement or no account.
 * Never writes and never throws on a missing account (unknown instead).
 */
export async function loadImportBalanceParity(
  db: CaptainDb,
  userId: string,
  input: {
    statement: BankImportStatementEnvelope | null | undefined;
    createdRows: readonly ImportBalanceParityRow[];
  },
): Promise<ImportBalanceParityResult | null> {
  const statement = input.statement;
  const accountId = statement?.accountId?.trim();
  if (!statement || !accountId) return null;

  const [account] = await db
    .select({
      accountType: accounts.accountType,
      connectionStatus: accounts.connectionStatus,
      nativeCurrency: accounts.nativeCurrency,
      isActive: accounts.isActive,
    })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));
  const [link] = await db
    .select({ id: bankAisConnections.id })
    .from(bankAisConnections)
    .where(
      and(
        eq(bankAisConnections.accountId, accountId),
        eq(bankAisConnections.userId, userId),
        ne(bankAisConnections.status, "revoked"),
      ),
    )
    .limit(1);
  const manualCash =
    account != null &&
    isManualCashBalanceAccount({
      accountType: String(account.accountType),
      connectionStatus: account.connectionStatus,
      hasBankLink: link != null,
      nativeCurrency: account.nativeCurrency,
      isActive: account.isActive,
    });

  const balances = manualCash
    ? await loadCashWalletBalances(db, [userId], [accountId])
    : new Map<string, number>();
  const [latest] = await db
    .select({ date: max(budgetTransactions.date) })
    .from(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, userId),
        inArray(budgetTransactions.accountId, [accountId]),
        sql`${budgetTransactions.splitRole} is distinct from ${BOOKING_CASH_EXCLUDED_SPLIT_ROLE}`,
        notClearedHashedTwinClause(),
      ),
    );
  const openings = manualCash
    ? await loadEurCashOpeningAsOfByAccount(db, [userId], [accountId])
    : new Map<string, string>();

  return computeImportBalanceParity({
    closing: statement.closing,
    periodEnd: statement.periodEnd,
    currency: statement.currency,
    multiStatement: statement.multiStatement === true,
    manualCash,
    westaraBalance: balances.get(accountId),
    latestBookingDate: latest?.date ? String(latest.date).slice(0, 10) : null,
    openingAsOf: openings.get(accountId) ?? null,
    createdRows: input.createdRows,
  });
}

/**
 * Stored statement check follows the parity: a balance gap turns a "balanced"
 * file check into a gap. `integrityDelta` is closing − Westara, as the file
 * check counts ({@link importParityStatementGapDelta}).
 */
export async function markStatementBalanceGap(
  db: CaptainDb,
  userId: string,
  statement: AccountStatementRow,
  gapDelta: number,
): Promise<AccountStatementRow> {
  const integrityDelta = roundStatementMoney(gapDelta);
  await db
    .update(accountStatements)
    .set({ integrityStatus: "gap", integrityDelta: String(integrityDelta) })
    .where(
      and(
        eq(accountStatements.id, statement.id),
        eq(accountStatements.userId, userId),
      ),
    );
  return { ...statement, integrityStatus: "gap", integrityDelta };
}

/**
 * Second statement check for a bank-import save: parity, and a gap turns the
 * stored statement check into a gap. `statement` is the stored row.
 */
export async function checkImportBalanceParity(
  db: CaptainDb,
  userId: string,
  input: {
    envelope: BankImportStatementEnvelope | null | undefined;
    statement: AccountStatementRow | null;
    createdRows: readonly ImportBalanceParityRow[];
  },
): Promise<{
  balanceParity: ImportBalanceParityResult | null;
  statement: AccountStatementRow | null;
}> {
  const balanceParity = await loadImportBalanceParity(db, userId, {
    statement: input.envelope,
    createdRows: input.createdRows,
  });
  const gapDelta = importParityStatementGapDelta(
    balanceParity,
    input.statement?.integrityStatus,
  );
  const statement =
    gapDelta != null && input.statement
      ? await markStatementBalanceGap(db, userId, input.statement, gapDelta)
      : input.statement;
  return { balanceParity, statement };
}
