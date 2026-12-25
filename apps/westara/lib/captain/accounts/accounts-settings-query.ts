import "server-only";

import { eq, sql } from "drizzle-orm";
import { loadAccountLinkExtras } from "@/lib/captain/accounts/account-link-extras";
import {
  accountSettingsSelect,
  extrasToRowCounts,
  fetchAccountHoldingBreakdowns,
  fetchAccountTransactionStats,
  toSettingsRow,
} from "@/lib/captain/accounts/accounts-settings-map";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import {
  findMissingCashBalances,
  isManualCashBalanceAccount,
  loadCashWalletBooks,
} from "@/lib/captain/accounts/cash-wallet-balance";
import { isLoanEligibleOther } from "@/lib/captain/accounts/illiquid-shared";
import { withLoanListValue } from "@/lib/captain/accounts/loan-list-shared";
import { isFxCashWallet } from "@/lib/captain/budget/budget-cash-fx-networth-shared";
import { getLatestClosingByAccountIds } from "@/lib/captain/budget/budget-statements";
import { isPortemonnaieEnabledForUser } from "@/lib/captain/budget/portemonnaie-enabled";
import { revealRowsAccountBookFields } from "@/lib/captain/crypto/household-envelope";
import { loadEurCashOpeningMetaByAccount } from "@/lib/captain/fleet/cash-opening-as-of";
import { getFxRatesToBase } from "@/lib/captain/fx/fx-service";
import {
  amountInBaseCurrency,
  portfolioCurrenciesDiffer,
} from "@/lib/captain/fx/fx-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import { ensureCaptainProfileForRead } from "@/lib/captain/profile/ensure-captain-profile";
import {
  attachReceivableSettingsRows,
  loadReceivableBooks,
} from "@/lib/captain/receivables/receivables-query";
import {
  loadStatementSleeveTotalInputs,
  statementSleeveTotalsByAccount,
} from "@/lib/captain/statements/statement-query";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import { accounts, holdings } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function getAccountsSettings(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<AccountSettingsRow[]> {
  await ensureCaptainProfileForRead(actorUserId);
  const [scope, portemonnaieOn] = await Promise.all([
    resolveHouseholdLedgerScope(actorUserId, personFilter),
    isPortemonnaieEnabledForUser(actorUserId),
  ]);
  if (scope.filterUserIds.length === 0) return [];
  const userIds = scope.filterUserIds;
  const [profile, loaded] = await Promise.all([
    getCaptainProfile(actorUserId),
    withHouseholdLedgerDb(scope, async (db) => {
      const [rows, txStats, breakdowns, walletLinkRows] = await Promise.all([
        db
          .select({
            ...accountSettingsSelect,
            positionCount: sql<number>`count(${holdings.id})::int`,
            totalValue: sql<string>`coalesce(sum(${holdings.marketValue}), 0)`,
            costBasisBase: sql<string>`coalesce(sum(coalesce(${holdings.costBasisBase}, ${holdings.costBasis}, 0)), 0)`,
          })
          .from(accounts)
          .leftJoin(holdings, eq(holdings.accountId, accounts.id))
          .where(ledgerUserIdPredicate(accounts.userId, userIds))
          .groupBy(accounts.id)
          .orderBy(accounts.sortOrder, accounts.name),
        fetchAccountTransactionStats(db, userIds),
        fetchAccountHoldingBreakdowns(db, userIds),
        portemonnaieOn
          ? db
              .select({ id: cashWalletLinks.walletAccountId })
              .from(cashWalletLinks)
              .where(ledgerUserIdPredicate(cashWalletLinks.userId, userIds))
          : Promise.resolve([] as { id: string }[]),
      ]);
      const linkedWalletIds = new Set(walletLinkRows.map((row) => row.id));
      const allAccountIds = rows.map((row) => row.id);
      const bankCashAccountIds = rows
        .filter((row) => String(row.accountType) === "bank_cash")
        .map((row) => row.id);
      const [extras, sleeveInputs, books, cashOpeningMeta] = await Promise.all([
        loadAccountLinkExtras(db, userIds, allAccountIds),
        loadStatementSleeveTotalInputs(db, userIds),
        loadReceivableBooks(db, allAccountIds),
        loadEurCashOpeningMetaByAccount(db, userIds, bankCashAccountIds),
      ]);
      // Manual Bargeld: same balance as the card and fleet (logbook + bookings).
      const manualCash = rows.filter((row) =>
        isManualCashBalanceAccount({
          accountType: String(row.accountType),
          connectionStatus: row.connectionStatus as string | null,
          hasBankLink: extras.get(row.id)?.liveBookSources?.ais ?? false,
          nativeCurrency: row.nativeCurrency as string | null,
        }),
      );
      const cashBooks = await loadCashWalletBooks(
        db,
        userIds,
        manualCash.map((row) => row.id),
      );
      const missingBalances = await findMissingCashBalances(
        db,
        userIds,
        manualCash,
        cashBooks,
      );
      return {
        rows,
        txStats,
        breakdowns,
        linkedWalletIds,
        extras,
        cashBooks,
        missingBalances,
        sleeveInputs,
        books,
        cashOpeningMeta,
      };
    }),
  ]);

  const revealed = await revealRowsAccountBookFields(loaded.rows);
  const mapped = revealed.map((row) => {
    const tx = loaded.txStats.get(row.id);
    const breakdown = loaded.breakdowns.get(row.id);
    const extra = loaded.extras.get(row.id);
    const balanceMissing = loaded.missingBalances.get(row.id) ?? null;
    const cashBalance = balanceMissing
      ? 0
      : loaded.cashBooks.get(row.id)?.balance;
    const settingsBase =
      cashBalance !== undefined
        ? toSettingsRow(row, {
            positionCount: row.positionCount ?? 0,
            totalValue: cashBalance,
            costBasisBase: Number(row.costBasisBase ?? 0),
            transactionCount: tx?.transactionCount ?? 0,
            ...extrasToRowCounts(extra),
            actualsNet: cashBalance,
            netFlowEur: tx?.netFlowEur ?? 0,
            cashValue: cashBalance,
            btcValue: 0,
            xbtValue: 0,
            btcQuantity: 0,
            xbtQuantity: 0,
            equitiesValue: 0,
            cashQuantityBySymbol: { EUR: cashBalance },
          })
        : toSettingsRow(row, {
            positionCount: row.positionCount ?? 0,
            totalValue: Number(row.totalValue ?? 0),
            costBasisBase: Number(row.costBasisBase ?? 0),
            transactionCount: tx?.transactionCount ?? 0,
            ...extrasToRowCounts(extra),
            netFlowEur: tx?.netFlowEur ?? 0,
            cashValue: breakdown?.cashValue ?? 0,
            btcValue: breakdown?.btcValue ?? 0,
            xbtValue: breakdown?.xbtValue ?? 0,
            btcQuantity: breakdown?.btcQuantity ?? 0,
            xbtQuantity: breakdown?.xbtQuantity ?? 0,
            equitiesValue: breakdown?.equitiesValue ?? 0,
            cashQuantityBySymbol: breakdown?.cashQuantityBySymbol,
          });
    const settingsRow = {
      ...settingsBase,
      ...(balanceMissing
        ? { balanceMissing, nativeCashBalance: null }
        : { balanceAsOf: loaded.cashBooks.get(row.id)?.asOfDate ?? null }),
      cashOpeningAsOf: loaded.cashOpeningMeta.get(row.id)?.asOfDate ?? null,
      cashOpeningUpdatedAt:
        loaded.cashOpeningMeta.get(row.id)?.updatedAt ?? null,
    };
    // Flag on: a non-EUR Portemonnaie is not in the Konten / owner total.
    // A CHF Sparkonto that is not a wallet stays as loaded.
    if (
      portemonnaieOn &&
      isFxCashWallet({
        id: row.id,
        accountType: String(row.accountType),
        nativeCurrency: row.nativeCurrency,
        connectionStatus: row.connectionStatus,
        isActive: row.isActive,
        hasBankLink: extra?.liveBookSources?.ais ?? false,
        isPortemonnaie: row.isPortemonnaie,
        isLinkedWallet: loaded.linkedWalletIds.has(row.id),
      })
    ) {
      return { ...settingsRow, totalValue: 0, cashValue: 0, actualsNet: 0 };
    }
    return settingsRow;
  });
  const base = profile.baseCurrency;
  const currencies = new Set<string>([base]);
  for (const row of mapped) {
    currencies.add(row.nativeCurrency);
  }
  for (const sleeve of loaded.sleeveInputs) {
    currencies.add(String(sleeve.currency ?? base).toUpperCase());
  }
  const loanIds = mapped
    .filter((row) =>
      isLoanEligibleOther({
        accountType: row.accountType,
        remoteKind: row.aisRemoteKind,
      }),
    )
    .map((row) => row.id);
  const [rates, closings] = await Promise.all([
    getFxRatesToBase([...currencies], base),
    loanIds.length > 0
      ? getLatestClosingByAccountIds(actorUserId, loanIds, personFilter).catch(
          (): Record<string, number | null> => ({}),
        )
      : Promise.resolve<Record<string, number | null>>({}),
  ]);
  const toBase = (
    amount: number | null | undefined,
    currency: string,
  ): number | null => amountInBaseCurrency(amount, currency, base, rates);
  const withBase = mapped.map((row) => ({
    ...row,
    yourValueBase: toBase(row.yourValue ?? null, row.nativeCurrency),
    remainingPrincipalBase: toBase(
      row.remainingPrincipal ?? null,
      row.nativeCurrency,
    ),
    originalPrincipalBase: toBase(
      row.originalPrincipal ?? null,
      row.nativeCurrency,
    ),
  }));
  const loaned = withBase.map((row) => {
    const closing = closings[row.id];
    const convertedClosing =
      closing == null ? null : toBase(closing, row.nativeCurrency);
    const loanClosingBase =
      convertedClosing == null ? undefined : convertedClosing;
    const aisFxMissing =
      closing != null &&
      convertedClosing == null &&
      portfolioCurrenciesDiffer(row.nativeCurrency, base);
    const valued = withLoanListValue(
      aisFxMissing ? { ...row, loanFxMissing: true } : row,
      loanClosingBase,
      { baseCurrency: base },
    );
    if (loanClosingBase === undefined) return valued;
    return { ...valued, loanClosingBase };
  });
  const sleeveTotals = statementSleeveTotalsByAccount(
    loaded.sleeveInputs,
    base,
    rates,
  );
  const withSleeves = loaned.map((row) => {
    const extra = sleeveTotals.get(row.id);
    if (!extra) return row;
    return {
      ...row,
      totalValue: row.totalValue + extra.value,
      positionCount: row.positionCount + extra.count,
    };
  });
  return attachReceivableSettingsRows(withSleeves, loaded.books, {
    baseCurrency: base,
    rates,
  });
}
