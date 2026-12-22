import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { getFxRatesToBase } from "@/lib/captain/fx/fx-service";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  projectReceivableView,
  type ReceivableStoredBook,
  type ReceivableStoredEvent,
  type ReceivableStoredTerms,
  receivableBookFromStored,
  withReceivableSettingsValue,
} from "@/lib/captain/receivables/receivable-project-shared";
import { isReceivableAccountType } from "@/lib/captain/receivables/receivable-types-shared";
import {
  accounts,
  receivableEvents,
  receivableTerms,
} from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type ReceivableWealthContribution = {
  netSum: number;
  includedCount: number;
  fxMissing: boolean;
};

function todayIso(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export async function loadReceivableBooks(
  db: CaptainDb,
  accountIds: readonly string[],
): Promise<Map<string, ReceivableStoredBook>> {
  const ids = [...new Set(accountIds.filter(Boolean))];
  const out = new Map<string, ReceivableStoredBook>();
  if (ids.length === 0) return out;
  const [terms, events] = await Promise.all([
    db
      .select({
        accountId: receivableTerms.accountId,
        planKind: receivableTerms.planKind,
        instalment: receivableTerms.instalment,
        firstDue: receivableTerms.firstDue,
        dueDate: receivableTerms.dueDate,
        interestRatePa: receivableTerms.interestRatePa,
        closedReason: receivableTerms.closedReason,
        closedAt: receivableTerms.closedAt,
      })
      .from(receivableTerms)
      .where(inArray(receivableTerms.accountId, ids)),
    db
      .select({
        id: receivableEvents.id,
        accountId: receivableEvents.accountId,
        kind: receivableEvents.kind,
        amount: receivableEvents.amount,
        currency: receivableEvents.currency,
        date: receivableEvents.date,
        source: receivableEvents.source,
      })
      .from(receivableEvents)
      .where(inArray(receivableEvents.accountId, ids)),
  ]);
  const eventsByAccount = new Map<string, ReceivableStoredEvent[]>();
  for (const event of events) {
    const list = eventsByAccount.get(event.accountId) ?? [];
    list.push(event);
    eventsByAccount.set(event.accountId, list);
  }
  const termsByAccount = new Map<string, ReceivableStoredTerms>();
  for (const term of terms) termsByAccount.set(term.accountId, term);
  for (const id of ids) {
    out.set(
      id,
      receivableBookFromStored({
        terms: termsByAccount.get(id) ?? null,
        events: eventsByAccount.get(id) ?? [],
      }),
    );
  }
  return out;
}

export function attachReceivableSettingsRows<
  T extends {
    id: string;
    accountType: string;
    nativeCurrency: string;
    includeInTotal?: boolean;
    totalValue: number;
  },
>(
  rows: readonly T[],
  books: ReadonlyMap<string, ReceivableStoredBook>,
  input: {
    baseCurrency: string;
    rates: ReadonlyMap<string, number>;
    today?: string;
  },
): Array<
  T & {
    receivable?: ReturnType<typeof projectReceivableView> | null;
    receivableFxMissing?: boolean;
  }
> {
  const today = input.today ?? todayIso();
  return rows.map((row) => {
    if (!isReceivableAccountType(row.accountType)) return row;
    const view = projectReceivableView({
      book: books.get(row.id) ?? null,
      currency: row.nativeCurrency,
      baseCurrency: input.baseCurrency,
      rates: input.rates,
      today,
    });
    return withReceivableSettingsValue(row, view);
  });
}

export async function getReceivableWealthContribution(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<ReceivableWealthContribution> {
  const empty = { netSum: 0, includedCount: 0, fxMissing: false };
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return empty;
  const profile = await getCaptainProfile(actorUserId);
  const base = profile.baseCurrency;
  const rows = await withHouseholdLedgerDb(scope, async (db) => {
    const accountsRows = await db
      .select({
        id: accounts.id,
        nativeCurrency: accounts.nativeCurrency,
        includeInTotal: accounts.includeInTotal,
        isActive: accounts.isActive,
      })
      .from(accounts)
      .where(
        and(
          ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
          eq(accounts.accountType, "receivable"),
          eq(accounts.isActive, true),
        ),
      );
    const books = await loadReceivableBooks(
      db,
      accountsRows.map((row) => row.id),
    );
    return { accountsRows, books };
  });
  const currencies = new Set<string>([base]);
  for (const row of rows.accountsRows) currencies.add(row.nativeCurrency);
  const rates = await getFxRatesToBase([...currencies], base);
  const today = todayIso();
  let netSum = 0;
  let includedCount = 0;
  let fxMissing = false;
  for (const row of rows.accountsRows) {
    const view = projectReceivableView({
      book: rows.books.get(row.id) ?? null,
      currency: row.nativeCurrency,
      baseCurrency: base,
      rates,
      today,
    });
    if (view.fxMissing && view.openBalance > 0) fxMissing = true;
    if (!row.includeInTotal || view.fxMissing || view.openBalanceBase == null) {
      continue;
    }
    if (view.openBalanceBase === 0) continue;
    netSum += view.openBalanceBase;
    includedCount += 1;
  }
  return { netSum, includedCount, fxMissing };
}
