import "server-only";

import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { canonicalInstitutionLogo } from "@/lib/captain/account-aggregation/institution-mark-shared";
import {
  type AccountLinkExtras,
  type AccountLiveBookSources,
  accountConnectionStatusFromLiveLinks,
  EMPTY_ACCOUNT_LINK_EXTRAS,
  EMPTY_ACCOUNT_LIVE_BOOK_SOURCES,
} from "@/lib/captain/accounts/accounts-settings-shared";
import { summarizeBankAisAccountRemotes } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { notClearedHashedTwinClause } from "@/lib/captain/budget/budget-transactions-visibility";
import {
  attachUserBookHouseholdIds,
  revealRowsBookHolderName,
} from "@/lib/captain/crypto/household-envelope";
import { ETORO_CONNECT_PICKER_LOGO_HREF } from "@/lib/captain/etoro-connect/etoro-connect-shared";
import { BOOKING_CASH_EXCLUDED_SPLIT_ROLE } from "@/lib/captain/fleet/booking-cash-fleet-shared";
import { IBKR_CONNECT_PICKER_LOGO_HREF } from "@/lib/captain/ibkr-connect/ibkr-connect-shared";
import {
  accountStatements,
  accounts,
  bankAisConnections,
  btcWatchConnections,
  budgetTransactions,
  etoroConnectCashAccounts,
  etoroConnectConnections,
  ibkrConnectCashAccounts,
  ibkrConnectConnections,
  statementSleeves,
  wealthapiConnectCashAccounts,
  wealthapiConnectConnections,
} from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import { ledgerUserIdPredicate } from "@/lib/household/ledger-scope";

function aisConnectionRank(status: string | null | undefined): number {
  if (status === "linked") return 0;
  if (status === "error" || status === "expired") return 1;
  if (status === "pending") return 2;
  return 3;
}

function emptyExtras(): AccountLinkExtras {
  return {
    ...EMPTY_ACCOUNT_LINK_EXTRAS,
    liveBookSources: { ...EMPTY_ACCOUNT_LIVE_BOOK_SOURCES },
    aisRemoteLabels: [],
  };
}

function markEtoroLive(cur: AccountLinkExtras | undefined): void {
  if (!cur) return;
  cur.liveBookSources.etoro = true;
  cur.institutionLogoUrl = ETORO_CONNECT_PICKER_LOGO_HREF;
}

function markWealthapiLive(
  cur: AccountLinkExtras | undefined,
  brand?: string | null,
): void {
  if (!cur) return;
  cur.liveBookSources.wealthapi = true;
  if (brand?.trim() && !cur.aisRemoteLabels.includes(brand.trim())) {
    cur.aisRemoteLabels = [...cur.aisRemoteLabels, brand.trim()];
  }
}

function markIbkrLive(cur: AccountLinkExtras | undefined): void {
  if (!cur) return;
  cur.liveBookSources.ibkr = true;
  cur.institutionLogoUrl = IBKR_CONNECT_PICKER_LOGO_HREF;
}

export async function loadAccountLinkExtras(
  db: CaptainDb,
  userIds: readonly string[],
  accountIds: string[],
): Promise<Map<string, AccountLinkExtras>> {
  const out = new Map<string, AccountLinkExtras>();
  if (accountIds.length === 0) return out;

  const [
    actuals,
    statements,
    sleeves,
    ais,
    watch,
    etoro,
    etoroCash,
    wealthapi,
    wealthapiCash,
    ibkr,
    ibkrCash,
  ] = await Promise.all([
    db
      .select({
        accountId: budgetTransactions.accountId,
        count: sql<number>`count(*)::int`,
        net: sql<string>`coalesce(sum(case
          when ${budgetTransactions.flow} = 'income' then ${budgetTransactions.amount}::numeric
          else -${budgetTransactions.amount}::numeric
        end), 0)`,
      })
      .from(budgetTransactions)
      .where(
        and(
          ledgerUserIdPredicate(budgetTransactions.userId, userIds),
          inArray(budgetTransactions.accountId, accountIds),
          // Identity + unsplit only. Legs repeat that amount (bookingCashActualsBook).
          sql`${budgetTransactions.splitRole} is distinct from ${BOOKING_CASH_EXCLUDED_SPLIT_ROLE}`,
          notClearedHashedTwinClause(),
        ),
      )
      .groupBy(budgetTransactions.accountId),
    db
      .select({
        accountId: accountStatements.accountId,
        count: sql<number>`count(*)::int`,
      })
      .from(accountStatements)
      .where(
        and(
          ledgerUserIdPredicate(accountStatements.userId, userIds),
          inArray(accountStatements.accountId, accountIds),
        ),
      )
      .groupBy(accountStatements.accountId),
    db
      .select({
        accountId: statementSleeves.accountId,
        count: sql<number>`count(*)::int`,
      })
      .from(statementSleeves)
      .where(
        and(
          ledgerUserIdPredicate(statementSleeves.userId, userIds),
          inArray(statementSleeves.accountId, accountIds),
        ),
      )
      .groupBy(statementSleeves.accountId),
    db
      .select({
        userId: bankAisConnections.userId,
        accountId: bankAisConnections.accountId,
        institutionName: bankAisConnections.institutionName,
        institutionLogoUrl: bankAisConnections.institutionLogoUrl,
        status: bankAisConnections.status,
        lastError: bankAisConnections.lastError,
        remoteDisplayName: bankAisConnections.remoteDisplayName,
        remoteKind: bankAisConnections.remoteKind,
        remoteHolderName: bankAisConnections.remoteHolderName,
        ibanMasked: bankAisConnections.ibanMasked,
      })
      .from(bankAisConnections)
      .where(
        and(
          ledgerUserIdPredicate(bankAisConnections.userId, userIds),
          inArray(bankAisConnections.accountId, accountIds),
          ne(bankAisConnections.status, "revoked"),
        ),
      ),
    db
      .select({ accountId: btcWatchConnections.accountId })
      .from(btcWatchConnections)
      .where(
        and(
          ledgerUserIdPredicate(btcWatchConnections.userId, userIds),
          inArray(btcWatchConnections.accountId, accountIds),
        ),
      ),
    db
      .select({ accountId: etoroConnectConnections.accountId })
      .from(etoroConnectConnections)
      .where(
        and(
          ledgerUserIdPredicate(etoroConnectConnections.userId, userIds),
          inArray(etoroConnectConnections.accountId, accountIds),
          inArray(etoroConnectConnections.status, ["active", "error"]),
        ),
      ),
    db
      .select({ accountId: etoroConnectCashAccounts.accountId })
      .from(etoroConnectCashAccounts)
      .innerJoin(
        etoroConnectConnections,
        eq(etoroConnectCashAccounts.connectionId, etoroConnectConnections.id),
      )
      .where(
        and(
          ledgerUserIdPredicate(etoroConnectCashAccounts.userId, userIds),
          inArray(etoroConnectCashAccounts.accountId, accountIds),
          inArray(etoroConnectConnections.status, ["active", "error"]),
        ),
      ),
    db
      .select({
        accountId: wealthapiConnectConnections.accountId,
        brandLabel: wealthapiConnectConnections.brandLabel,
      })
      .from(wealthapiConnectConnections)
      .where(
        and(
          ledgerUserIdPredicate(wealthapiConnectConnections.userId, userIds),
          inArray(wealthapiConnectConnections.accountId, accountIds),
          inArray(wealthapiConnectConnections.status, ["active", "error"]),
        ),
      ),
    db
      .select({
        accountId: wealthapiConnectCashAccounts.accountId,
        brandLabel: wealthapiConnectConnections.brandLabel,
      })
      .from(wealthapiConnectCashAccounts)
      .innerJoin(
        wealthapiConnectConnections,
        eq(
          wealthapiConnectCashAccounts.connectionId,
          wealthapiConnectConnections.id,
        ),
      )
      .where(
        and(
          ledgerUserIdPredicate(wealthapiConnectCashAccounts.userId, userIds),
          inArray(wealthapiConnectCashAccounts.accountId, accountIds),
          inArray(wealthapiConnectConnections.status, ["active", "error"]),
        ),
      ),
    db
      .select({ accountId: ibkrConnectConnections.accountId })
      .from(ibkrConnectConnections)
      .where(
        and(
          ledgerUserIdPredicate(ibkrConnectConnections.userId, userIds),
          inArray(ibkrConnectConnections.accountId, accountIds),
          inArray(ibkrConnectConnections.status, ["active", "error"]),
        ),
      ),
    db
      .select({ accountId: ibkrConnectCashAccounts.accountId })
      .from(ibkrConnectCashAccounts)
      .innerJoin(
        ibkrConnectConnections,
        eq(ibkrConnectCashAccounts.connectionId, ibkrConnectConnections.id),
      )
      .where(
        and(
          ledgerUserIdPredicate(ibkrConnectCashAccounts.userId, userIds),
          inArray(ibkrConnectCashAccounts.accountId, accountIds),
          inArray(ibkrConnectConnections.status, ["active", "error"]),
        ),
      ),
  ]);

  for (const id of accountIds) {
    out.set(id, emptyExtras());
  }
  for (const row of actuals) {
    if (!row.accountId) continue;
    const cur = out.get(row.accountId);
    if (cur) {
      cur.actualsCount = row.count ?? 0;
      cur.actualsNet = Number(row.net ?? 0);
    }
  }
  for (const row of statements) {
    if (!row.accountId) continue;
    const cur = out.get(row.accountId);
    if (cur) cur.statementCount = row.count ?? 0;
  }
  for (const row of sleeves) {
    if (!row.accountId) continue;
    const cur = out.get(row.accountId);
    if (cur) cur.statementSleeveCount = row.count ?? 0;
  }
  const aisRevealed = await revealRowsBookHolderName(
    await attachUserBookHouseholdIds(ais),
  );
  const remotesByAccount = new Map<string, typeof aisRevealed>();
  for (const row of aisRevealed) {
    if (!row.accountId) continue;
    const cur = out.get(row.accountId);
    if (!cur) continue;
    cur.liveBookSources.ais = true;
    const logo = canonicalInstitutionLogo(
      row.institutionLogoUrl,
      row.institutionName,
    );
    if (logo && !cur.institutionLogoUrl) cur.institutionLogoUrl = logo;
    const nextStatus = row.status ?? null;
    const nextRank = aisConnectionRank(nextStatus);
    if (cur.aisStatus == null || nextRank < aisConnectionRank(cur.aisStatus)) {
      cur.aisStatus = nextStatus;
      cur.aisLastError = row.lastError ?? null;
    }
    const list = remotesByAccount.get(row.accountId) ?? [];
    list.push(row);
    remotesByAccount.set(row.accountId, list);
  }
  for (const [accountId, remotes] of remotesByAccount) {
    const cur = out.get(accountId);
    if (!cur) continue;
    const summary = summarizeBankAisAccountRemotes(remotes);
    cur.aisRemoteCount = summary.count;
    cur.aisRemoteLabels = summary.labels;
    cur.aisRemoteKind = remotes[0]?.remoteKind ?? null;
  }
  for (const row of watch) {
    const cur = out.get(row.accountId);
    if (cur) cur.hasWatchOnly = true;
  }
  for (const row of etoro) {
    markEtoroLive(out.get(row.accountId));
  }
  for (const row of etoroCash) {
    markEtoroLive(out.get(row.accountId));
  }
  for (const row of wealthapi) {
    markWealthapiLive(out.get(row.accountId), row.brandLabel);
  }
  for (const row of wealthapiCash) {
    markWealthapiLive(out.get(row.accountId), row.brandLabel);
  }
  for (const row of ibkr) {
    markIbkrLive(out.get(row.accountId));
  }
  for (const row of ibkrCash) {
    markIbkrLive(out.get(row.accountId));
  }
  return out;
}

export function liveBookSourcesFromExtras(
  extra: AccountLinkExtras | undefined,
): AccountLiveBookSources {
  return extra?.liveBookSources ?? EMPTY_ACCOUNT_LIVE_BOOK_SOURCES;
}

export async function syncAccountConnectionStatusFromLiveSources(
  db: CaptainDb,
  userId: string,
  accountId: string,
): Promise<void> {
  const extras = await loadAccountLinkExtras(db, [userId], [accountId]);
  const extra = extras.get(accountId);
  await db
    .update(accounts)
    .set({
      connectionStatus: accountConnectionStatusFromLiveLinks({
        book: liveBookSourcesFromExtras(extra),
        watchOnly: extra?.hasWatchOnly ?? false,
        aisStatus: extra?.aisStatus ?? null,
      }),
      updatedAt: new Date(),
    })
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));
}
