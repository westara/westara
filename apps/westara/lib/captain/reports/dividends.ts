import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";

import { accountTypeAccentColor } from "@/lib/captain/accounts/accounts-settings-shared";
import {
  buildDividendReportTotals,
  dividendAccounts,
  mapLogbookDividendRow,
  summarizeDividendsByYear,
} from "@/lib/captain/reports/dividends-from-logbook-shared";
import type { DividendRow } from "@/lib/captain/reports/dividends-shared";
import {
  accounts,
  transactions,
  userInstruments,
} from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type {
  DividendReportTotals,
  DividendRow,
  DividendYearSummary,
} from "@/lib/captain/reports/dividends-shared";

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function ytdYearBerlin(): number {
  return Number(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Berlin",
      year: "numeric",
    }).format(new Date()),
  );
}

function resolveInstrumentNames(
  symbols: string[],
  instrumentRows: { symbol: string; name: string | null }[],
  txNames: Map<string, string | null>,
): Map<string, string | null> {
  const instrumentNameBySymbol = new Map<string, string>();
  for (const row of instrumentRows) {
    const key = row.symbol.toUpperCase();
    const trimmed = row.name?.trim();
    if (trimmed && !instrumentNameBySymbol.has(key)) {
      instrumentNameBySymbol.set(key, trimmed);
    }
  }
  const names = new Map<string, string | null>();
  for (const symbol of symbols) {
    const upper = symbol.toUpperCase();
    const instrument = instrumentNameBySymbol.get(upper);
    const txName = txNames.get(upper)?.trim();
    names.set(upper, instrument || txName || null);
  }
  return names;
}

/** Dividend report rows — exclusively from logbook `transactions` (type dividend). */
async function getLogbookDividendRows(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<DividendRow[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  return withHouseholdLedgerDb(scope, async (db) => {
    const txRows = await db
      .select({
        id: transactions.id,
        symbol: transactions.symbol,
        name: transactions.name,
        accountId: transactions.accountId,
        accountName: accounts.name,
        accountColor: accounts.color,
        accountType: accounts.accountType,
        paymentDate: transactions.transactionDate,
        amount: transactions.amount,
        currency: transactions.currency,
        amountEur: transactions.amountEur,
        withholdingTax: transactions.tax,
        notes: transactions.notes,
        userId: transactions.userId,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(
        and(
          ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          eq(transactions.transactionType, "dividend"),
        ),
      )
      .orderBy(desc(transactions.transactionDate));

    const symbols = [...new Set(txRows.map((row) => row.symbol.toUpperCase()))];
    const instrumentRows =
      symbols.length > 0
        ? await db
            .select({
              symbol: userInstruments.symbol,
              name: userInstruments.name,
            })
            .from(userInstruments)
            .where(
              and(
                ledgerUserIdPredicate(
                  userInstruments.userId,
                  scope.filterUserIds,
                ),
                inArray(userInstruments.symbol, symbols),
              ),
            )
        : [];

    const latestTxName = new Map<string, string | null>();
    for (const row of txRows) {
      const upper = row.symbol.toUpperCase();
      const trimmed = row.name?.trim();
      if (trimmed) latestTxName.set(upper, trimmed);
    }

    const resolvedNames = resolveInstrumentNames(
      symbols,
      instrumentRows,
      latestTxName,
    );

    return txRows.map((row) =>
      mapLogbookDividendRow({
        id: row.id,
        symbol: row.symbol,
        name: row.name,
        accountId: row.accountId,
        accountName: row.accountName,
        accountColor: accountTypeAccentColor(row.accountType),
        accountType: row.accountType,
        paymentDate: String(row.paymentDate),
        amount: num(row.amount) ?? 0,
        currency: String(row.currency),
        amountEur: num(row.amountEur) ?? 0,
        withholdingTax: num(row.withholdingTax),
        notes: row.notes,
        resolvedName: resolvedNames.get(row.symbol.toUpperCase()) ?? null,
      }),
    );
  });
}

export async function getDividendRows(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<DividendRow[]> {
  return getLogbookDividendRows(userId, personFilter);
}

export async function getDividendsPageData(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
) {
  const rows = await getDividendRows(userId, personFilter);
  const yearSummaries = summarizeDividendsByYear(rows);
  const ytdYear = ytdYearBerlin();

  return {
    rows,
    yearSummaries,
    totals: buildDividendReportTotals(rows, ytdYear),
    defaultYear: yearSummaries[0]?.year ?? ytdYear,
    accounts: dividendAccounts(rows),
  };
}
