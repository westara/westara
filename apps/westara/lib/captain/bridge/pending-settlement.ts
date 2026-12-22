import "server-only";

import { and, eq, gte, inArray, lt, lte } from "drizzle-orm";

import {
  bankAisRemoteKindToCaptainType,
  parseBankAisRemoteKind,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  addIsoUtcDays,
  type BrokerCashShellRow,
  bookedSaleStillHeldSince,
  bookedSaleTradeSince,
  brokerCashSnapshotAsOfByDepot,
  type CrossMonthValuta,
  crossMonthValutaTradeSince,
  detectBookedSalesStillHeld,
  detectCrossMonthValuta,
  detectPendingSettlement,
  emptyCrossMonthValuta,
  emptyPendingSettlementSnapshot,
  type OpenHoldingForSettlement,
  omitTradesCoveredByBrokerCash,
  type PendingSettlementActual,
  type PendingSettlementSnapshot,
  type PendingSettlementTrade,
  pendingSettlementActualSince,
  pendingSettlementTradeSince,
} from "@/lib/captain/bridge/pending-settlement-shared";
import { notClearedHashedTwinClause } from "@/lib/captain/budget/budget-transactions-visibility";
import { revealBudgetTransactionRows } from "@/lib/captain/crypto/household-envelope";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  calendarDayYmdInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
} from "@/lib/captain/profile/timezone-shared";
import {
  accounts,
  bankAisConnections,
  budgetTransactions,
  etoroConnectCashAccounts,
  etoroConnectConnections,
  holdings,
  ibkrConnectCashAccounts,
  ibkrConnectConnections,
  transactions,
  userInstruments,
  wealthapiConnectCashAccounts,
  wealthapiConnectConnections,
} from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

const LIVE_AIS_STATUSES = ["linked", "error"] as const;

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function earlierIsoDay(a: string, b: string): string {
  return a < b ? a : b;
}

function normalizeInstitutionKey(
  value: string | null | undefined,
): string | null {
  const key = value?.trim().toLowerCase().replace(/\s+/g, " ") ?? "";
  return key.length > 0 ? key : null;
}

async function asOfForUser(userId: string): Promise<string> {
  try {
    const profile = await getCaptainProfile(userId);
    return calendarDayYmdInTimeZone(
      profile.timezone?.trim() || DEFAULT_CAPTAIN_TIMEZONE,
    );
  } catch {
    return calendarDayYmdInTimeZone(DEFAULT_CAPTAIN_TIMEZONE);
  }
}

type AisRemoteIndex = {
  /** finAPI login id per Westara account. Same id = same bank login. */
  loginIdByAccount: Map<string, string>;
  /** Open Banking cash only. Broker shells are not in this set. */
  aisCashAccountIds: Set<string>;
  aisNameByAccount: Map<string, string>;
};

function indexAisRemotes(
  remotes: readonly {
    accountId: string | null;
    remoteKind: string | null;
    vendorConnectionId: string | null;
    institutionId: string;
    institutionName: string | null;
  }[],
): AisRemoteIndex {
  const loginIdByAccount = new Map<string, string>();
  const aisCashAccountIds = new Set<string>();
  const aisNameByAccount = new Map<string, string>();
  for (const remote of remotes) {
    const accountId = remote.accountId?.trim();
    if (!accountId) continue;
    const loginId = remote.vendorConnectionId?.trim() ?? "";
    if (loginId && !loginIdByAccount.has(accountId)) {
      loginIdByAccount.set(accountId, loginId);
    }
    const name = normalizeInstitutionKey(
      remote.institutionName || remote.institutionId,
    );
    if (name && !aisNameByAccount.has(accountId)) {
      aisNameByAccount.set(accountId, name);
    }
    const captainType = bankAisRemoteKindToCaptainType(
      parseBankAisRemoteKind(remote.remoteKind),
    );
    if (captainType === "bank_cash" || captainType === "credit_card") {
      aisCashAccountIds.add(accountId);
    }
  }
  return { loginIdByAccount, aisCashAccountIds, aisNameByAccount };
}

async function loadAisRemoteIndex(
  db: CaptainDb,
  userIds: readonly string[],
): Promise<AisRemoteIndex> {
  const remotes = await db
    .select({
      accountId: bankAisConnections.accountId,
      remoteKind: bankAisConnections.remoteKind,
      vendorConnectionId: bankAisConnections.vendorConnectionId,
      institutionId: bankAisConnections.institutionId,
      institutionName: bankAisConnections.institutionName,
    })
    .from(bankAisConnections)
    .where(
      and(
        ledgerUserIdPredicate(bankAisConnections.userId, userIds),
        inArray(bankAisConnections.status, [...LIVE_AIS_STATUSES]),
      ),
    );
  return indexAisRemotes(remotes);
}

/**
 * Broker cash shells (eToro, WealthAPI, IBKR) linked to their depot.
 * Child books on the same connection share that cash. Not Actuals.
 */
async function loadBrokerCashShells(
  db: CaptainDb,
  userIds: readonly string[],
): Promise<BrokerCashShellRow[]> {
  const [etoro, wealthapi, ibkr] = await Promise.all([
    db
      .select({
        depotAccountId: etoroConnectConnections.accountId,
        shellAccountId: etoroConnectCashAccounts.accountId,
        shellAccountType: accounts.accountType,
      })
      .from(etoroConnectConnections)
      .innerJoin(
        etoroConnectCashAccounts,
        eq(etoroConnectCashAccounts.connectionId, etoroConnectConnections.id),
      )
      .innerJoin(accounts, eq(accounts.id, etoroConnectCashAccounts.accountId))
      .where(ledgerUserIdPredicate(etoroConnectConnections.userId, userIds)),
    db
      .select({
        depotAccountId: wealthapiConnectConnections.accountId,
        shellAccountId: wealthapiConnectCashAccounts.accountId,
        shellAccountType: accounts.accountType,
      })
      .from(wealthapiConnectConnections)
      .innerJoin(
        wealthapiConnectCashAccounts,
        eq(
          wealthapiConnectCashAccounts.connectionId,
          wealthapiConnectConnections.id,
        ),
      )
      .innerJoin(
        accounts,
        eq(accounts.id, wealthapiConnectCashAccounts.accountId),
      )
      .where(
        ledgerUserIdPredicate(wealthapiConnectConnections.userId, userIds),
      ),
    db
      .select({
        depotAccountId: ibkrConnectConnections.accountId,
        shellAccountId: ibkrConnectCashAccounts.accountId,
        shellAccountType: accounts.accountType,
      })
      .from(ibkrConnectConnections)
      .innerJoin(
        ibkrConnectCashAccounts,
        eq(ibkrConnectCashAccounts.connectionId, ibkrConnectConnections.id),
      )
      .innerJoin(accounts, eq(accounts.id, ibkrConnectCashAccounts.accountId))
      .where(ledgerUserIdPredicate(ibkrConnectConnections.userId, userIds)),
  ]);
  return [...etoro, ...wealthapi, ...ibkr];
}

async function loadCashSnapshotAsOf(
  db: CaptainDb,
  userIds: readonly string[],
  cashAccountIds: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (cashAccountIds.length === 0) return out;
  const rows = await db
    .select({
      accountId: transactions.accountId,
      date: transactions.transactionDate,
    })
    .from(transactions)
    .where(
      and(
        ledgerUserIdPredicate(transactions.userId, userIds),
        inArray(transactions.accountId, [...cashAccountIds]),
        eq(transactions.transactionType, "opening_balance"),
      ),
    );
  for (const row of rows) {
    const day = String(row.date).slice(0, 10);
    const prev = out.get(row.accountId) ?? "";
    if (day > prev) out.set(row.accountId, day);
  }
  return out;
}

async function loadBrokerCashCoverage(
  db: CaptainDb,
  userIds: readonly string[],
): Promise<{
  hasCashShell: boolean;
  snapshotAsOfByDepot: Map<string, string>;
}> {
  const shells = await loadBrokerCashShells(db, userIds);
  const hasCashShell = shells.some(
    (row) => row.shellAccountType === "bank_cash",
  );
  const cashIds = [
    ...new Set(
      shells
        .filter((row) => row.shellAccountType === "bank_cash")
        .map((row) => row.shellAccountId),
    ),
  ];
  const snapshotAsOfByCashAccount = await loadCashSnapshotAsOf(
    db,
    userIds,
    cashIds,
  );
  return {
    hasCashShell,
    snapshotAsOfByDepot: brokerCashSnapshotAsOfByDepot({
      shells,
      snapshotAsOfByCashAccount,
    }),
  };
}

/**
 * Detect Logbook buys/sells whose cash booking on the same bank login is missing,
 * and Giro sales whose depot sell is still missing while the name stays open.
 * Open Banking uses that login's Giro. A broker cash snapshot on or after the
 * trade counts for that login. Fail-soft. Does not rewrite cash or AUM.
 */
export async function getPendingSettlementSnapshot(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<PendingSettlementSnapshot> {
  const asOf = await asOfForUser(actorUserId);
  try {
    const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
    if (scope.filterUserIds.length === 0) {
      return emptyPendingSettlementSnapshot(asOf);
    }

    return await withHouseholdLedgerDb(scope, async (db) => {
      const [ais, brokerCash] = await Promise.all([
        loadAisRemoteIndex(db, scope.filterUserIds),
        loadBrokerCashCoverage(db, scope.filterUserIds),
      ]);
      const cashAccountIds = ais.aisCashAccountIds;
      const loginIdByAccount = ais.loginIdByAccount;
      const institutionByAccount = new Map(ais.aisNameByAccount);

      if (cashAccountIds.size === 0 && !brokerCash.hasCashShell) {
        return emptyPendingSettlementSnapshot(asOf);
      }

      const cashIds = [...cashAccountIds];
      const tradeSince = earlierIsoDay(
        pendingSettlementTradeSince(asOf),
        bookedSaleTradeSince(asOf),
      );
      const actualSince = earlierIsoDay(
        pendingSettlementActualSince(asOf),
        bookedSaleStillHeldSince(asOf),
      );

      const [tradeRows, actualRows, accountRows, holdingRows] =
        await Promise.all([
          db
            .select({
              id: transactions.id,
              accountId: transactions.accountId,
              date: transactions.transactionDate,
              symbol: transactions.symbol,
              name: transactions.name,
              transactionType: transactions.transactionType,
              amountEur: transactions.amountEur,
              quantity: transactions.quantity,
              price: transactions.price,
              fee: transactions.fee,
              feeBase: transactions.feeBase,
              notes: transactions.notes,
              accountType: accounts.accountType,
              institutionName: accounts.institutionName,
            })
            .from(transactions)
            .innerJoin(accounts, eq(transactions.accountId, accounts.id))
            .where(
              and(
                ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
                inArray(transactions.transactionType, ["buy", "sell"]),
                gte(transactions.transactionDate, tradeSince),
                lte(transactions.transactionDate, asOf),
              ),
            ),
          cashIds.length === 0
            ? Promise.resolve([])
            : db
                .select({
                  id: budgetTransactions.id,
                  accountId: budgetTransactions.accountId,
                  date: budgetTransactions.date,
                  payee: budgetTransactions.payee,
                  bankPayee: budgetTransactions.bankPayee,
                  notes: budgetTransactions.notes,
                  amount: budgetTransactions.amount,
                  flow: budgetTransactions.flow,
                })
                .from(budgetTransactions)
                .where(
                  and(
                    ledgerUserIdPredicate(
                      budgetTransactions.userId,
                      scope.filterUserIds,
                    ),
                    inArray(budgetTransactions.accountId, cashIds),
                    gte(budgetTransactions.date, actualSince),
                    lte(budgetTransactions.date, asOf),
                    // A reconciled-away twin never settles a trade.
                    notClearedHashedTwinClause(),
                  ),
                ),
          db
            .select({
              id: accounts.id,
              institutionName: accounts.institutionName,
            })
            .from(accounts)
            .where(
              and(
                ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
                eq(accounts.isActive, true),
              ),
            ),
          db
            .select({
              accountId: holdings.accountId,
              symbol: holdings.symbol,
              name: holdings.name,
              quantity: holdings.quantity,
              isin: userInstruments.isin,
              wkn: userInstruments.wkn,
              institutionName: accounts.institutionName,
            })
            .from(holdings)
            .innerJoin(accounts, eq(holdings.accountId, accounts.id))
            .leftJoin(
              userInstruments,
              and(
                eq(userInstruments.userId, holdings.userId),
                eq(userInstruments.symbol, holdings.symbol),
              ),
            )
            .where(
              and(
                ledgerUserIdPredicate(holdings.userId, scope.filterUserIds),
                eq(accounts.isActive, true),
                eq(accounts.accountType, "bank_portfolio"),
              ),
            ),
        ]);

      for (const row of accountRows) {
        const key = normalizeInstitutionKey(row.institutionName);
        if (key) institutionByAccount.set(row.id, key);
      }

      const trades: PendingSettlementTrade[] = [];
      for (const row of tradeRows) {
        const type = row.transactionType;
        if (type !== "buy" && type !== "sell") continue;
        const amountEur = num(row.amountEur);
        const quantity = num(row.quantity);
        if (amountEur == null || quantity == null) continue;
        trades.push({
          id: row.id,
          accountId: row.accountId,
          date: String(row.date),
          symbol: row.symbol,
          name: row.name,
          transactionType: type,
          amountEur,
          quantity,
          price: num(row.price),
          fee: num(row.fee),
          feeBase: num(row.feeBase),
          notes: row.notes,
          accountType: row.accountType,
          institutionKey: institutionByAccount.get(row.accountId) ?? null,
          institutionLoginId: loginIdByAccount.get(row.accountId) ?? null,
        });
      }

      const revealedActuals = await revealBudgetTransactionRows(actualRows);
      const actuals: PendingSettlementActual[] = [];
      for (const row of revealedActuals) {
        const amount = num(row.amount);
        if (amount == null) continue;
        const accountId = row.accountId;
        if (!accountId || !cashAccountIds.has(accountId)) continue;
        actuals.push({
          id: row.id,
          accountId,
          date: String(row.date),
          payee: row.payee,
          bankPayee: row.bankPayee,
          notes: row.notes,
          amount,
          flow: row.flow === "income" ? "income" : "expense",
          institutionKey: institutionByAccount.get(accountId) ?? null,
          institutionLoginId: loginIdByAccount.get(accountId) ?? null,
        });
      }

      const openHoldings: OpenHoldingForSettlement[] = [];
      for (const row of holdingRows) {
        const quantity = num(row.quantity);
        if (quantity == null || quantity <= 0) continue;
        openHoldings.push({
          accountId: row.accountId,
          symbol: row.symbol,
          name: row.name,
          isin: row.isin,
          wkn: row.wkn,
          quantity,
          institutionKey:
            institutionByAccount.get(row.accountId) ??
            normalizeInstitutionKey(row.institutionName),
          institutionLoginId: loginIdByAccount.get(row.accountId) ?? null,
        });
      }

      const settlement = detectPendingSettlement({
        asOf,
        trades: omitTradesCoveredByBrokerCash(
          trades,
          brokerCash.snapshotAsOfByDepot,
        ),
        actuals,
      });
      const booked = detectBookedSalesStillHeld({
        asOf,
        trades,
        actuals,
        holdings: openHoldings,
      });
      return {
        ...settlement,
        bookedSalesStillHeldAmount: booked.amount,
        bookedSalesStillHeld: booked.sales,
      };
    });
  } catch {
    return emptyPendingSettlementSnapshot(asOf);
  }
}

/**
 * Giro Abrechnung this month for logbook trades dated last month.
 * Fail-soft: never throws into Bridge. Does not rewrite AUM.
 */
export async function getCrossMonthValuta(
  actorUserId: string,
  input: {
    monthStart: string;
    nextMonthStart: string;
    closed?: boolean;
    personFilter?: HouseholdPersonFilter;
  },
): Promise<CrossMonthValuta> {
  const monthStart = input.monthStart.trim().slice(0, 10);
  const nextMonthStart = input.nextMonthStart.trim().slice(0, 10);
  const lastDay = addIsoUtcDays(nextMonthStart, -1);
  const today = await asOfForUser(actorUserId);
  const asOf = input.closed || today > lastDay ? lastDay : today;
  const personFilter = input.personFilter ?? { kind: "all" };

  try {
    const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
    if (scope.filterUserIds.length === 0) {
      return emptyCrossMonthValuta();
    }

    return await withHouseholdLedgerDb(scope, async (db) => {
      const [accountRows, ais, brokerCash] = await Promise.all([
        db
          .select({
            id: accounts.id,
            accountType: accounts.accountType,
            institutionName: accounts.institutionName,
          })
          .from(accounts)
          .where(ledgerUserIdPredicate(accounts.userId, scope.filterUserIds)),
        loadAisRemoteIndex(db, scope.filterUserIds),
        loadBrokerCashCoverage(db, scope.filterUserIds),
      ]);

      const institutionByAccount = new Map(ais.aisNameByAccount);
      const loginIdByAccount = ais.loginIdByAccount;
      const cashAccountIds = new Set<string>();
      for (const row of accountRows) {
        const key = normalizeInstitutionKey(row.institutionName);
        if (key) institutionByAccount.set(row.id, key);
        if (
          row.accountType === "bank_cash" ||
          row.accountType === "credit_card"
        ) {
          cashAccountIds.add(row.id);
        }
      }

      if (cashAccountIds.size === 0) {
        return emptyCrossMonthValuta();
      }

      const cashIds = [...cashAccountIds];
      const tradeSince = crossMonthValutaTradeSince(monthStart);

      const [tradeRows, actualRows] = await Promise.all([
        db
          .select({
            id: transactions.id,
            accountId: transactions.accountId,
            date: transactions.transactionDate,
            symbol: transactions.symbol,
            name: transactions.name,
            transactionType: transactions.transactionType,
            amountEur: transactions.amountEur,
            quantity: transactions.quantity,
            price: transactions.price,
            fee: transactions.fee,
            feeBase: transactions.feeBase,
            notes: transactions.notes,
            accountType: accounts.accountType,
            institutionName: accounts.institutionName,
          })
          .from(transactions)
          .innerJoin(accounts, eq(transactions.accountId, accounts.id))
          .where(
            and(
              ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
              inArray(transactions.transactionType, ["buy", "sell"]),
              gte(transactions.transactionDate, tradeSince),
              lt(transactions.transactionDate, monthStart),
            ),
          ),
        db
          .select({
            id: budgetTransactions.id,
            accountId: budgetTransactions.accountId,
            date: budgetTransactions.date,
            payee: budgetTransactions.payee,
            bankPayee: budgetTransactions.bankPayee,
            notes: budgetTransactions.notes,
            amount: budgetTransactions.amount,
            flow: budgetTransactions.flow,
          })
          .from(budgetTransactions)
          .where(
            and(
              ledgerUserIdPredicate(
                budgetTransactions.userId,
                scope.filterUserIds,
              ),
              inArray(budgetTransactions.accountId, cashIds),
              gte(budgetTransactions.date, monthStart),
              lte(budgetTransactions.date, asOf),
              notClearedHashedTwinClause(),
            ),
          ),
      ]);

      const trades: PendingSettlementTrade[] = [];
      for (const row of tradeRows) {
        const type = row.transactionType;
        if (type !== "buy" && type !== "sell") continue;
        const amountEur = num(row.amountEur);
        const quantity = num(row.quantity);
        if (amountEur == null || quantity == null) continue;
        trades.push({
          id: row.id,
          accountId: row.accountId,
          date: String(row.date),
          symbol: row.symbol,
          name: row.name,
          transactionType: type,
          amountEur,
          quantity,
          price: num(row.price),
          fee: num(row.fee),
          feeBase: num(row.feeBase),
          notes: row.notes,
          accountType: row.accountType,
          institutionKey: institutionByAccount.get(row.accountId) ?? null,
          institutionLoginId: loginIdByAccount.get(row.accountId) ?? null,
        });
      }

      const revealedActuals = await revealBudgetTransactionRows(actualRows);
      const actuals: PendingSettlementActual[] = [];
      for (const row of revealedActuals) {
        const amount = num(row.amount);
        if (amount == null) continue;
        const accountId = row.accountId;
        if (!accountId || !cashAccountIds.has(accountId)) continue;
        actuals.push({
          id: row.id,
          accountId,
          date: String(row.date),
          payee: row.payee,
          bankPayee: row.bankPayee,
          notes: row.notes,
          amount,
          flow: row.flow === "income" ? "income" : "expense",
          institutionKey: institutionByAccount.get(accountId) ?? null,
          institutionLoginId: loginIdByAccount.get(accountId) ?? null,
        });
      }

      return detectCrossMonthValuta({
        monthStart,
        nextMonthStart,
        asOf,
        trades: omitTradesCoveredByBrokerCash(
          trades,
          brokerCash.snapshotAsOfByDepot,
        ),
        actuals,
      });
    });
  } catch {
    return emptyCrossMonthValuta();
  }
}
