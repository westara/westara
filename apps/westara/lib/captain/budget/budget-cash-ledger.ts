/**
 * Portemonnaie logbook rows, corrected on /cash: the opening balance and the
 * movements typed by hand. Rows from a file, and deposits whose withdrawal is
 * gone, can be removed. Activity does not show or write these rows.
 */

import "server-only";

import { and, eq, min, ne } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { recordOpsEvent } from "@/lib/captain/audit/ops-audit";
import { assertDesignatedPortemonnaieNonNegative } from "@/lib/captain/budget/budget-cash-floor";
import {
  type CashLedgerEditKind,
  cashLedgerAmountAllowed,
  cashLedgerEditKind,
} from "@/lib/captain/budget/budget-cash-ledger-shared";
import { assertCashWalletWriteAllowed } from "@/lib/captain/budget/budget-cash-wallet";
import { refreshWalletHoldingWithDb } from "@/lib/captain/budget/budget-cash-wallet-holdings";
import { berlinCashToday } from "@/lib/captain/budget/budget-cash-wallet-shared";
import { withdrawalDepositOutlivedBooking } from "@/lib/captain/budget/budget-cash-withdrawal-booking";
import { readCanonicalCashOpeningBalance } from "@/lib/captain/fleet/holdings-projection";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { getHistoricalFxRate } from "@/lib/captain/fx/fx-service";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import { applyCashBalanceSnapshotInTx } from "@/lib/captain/import/cash-snapshot";
import { normalizeLedgerEventDate } from "@/lib/captain/ledger/stock-split-shared";
import type { CaptainDb } from "@/lib/db";
import { profiles } from "@/lib/db/auth-schema";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import { accounts, transactions } from "@/lib/db/domain-schema";
import {
  type HouseholdLedgerScope,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import type { CaptainLocale } from "@/lib/i18n/config";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function assertLedgerInput(
  kind: CashLedgerEditKind,
  input: { amount: number; date: string },
): void {
  if (!cashLedgerAmountAllowed(kind, input.amount)) {
    throw new DomainError("INVALID_AMOUNT");
  }
  if (!ISO_DAY.test(input.date) || input.date > berlinCashToday(new Date())) {
    throw new DomainError("CASH_DATE_IN_FUTURE");
  }
}

/** The wallet row, locked. Refuses an account that is not a EUR Portemonnaie. */
async function lockWallet(
  db: CaptainDb,
  scope: HouseholdLedgerScope,
  personFilter: HouseholdPersonFilter,
  accountId: string,
): Promise<{ id: string; userId: string }> {
  const [wallet] = await db
    .select({
      id: accounts.id,
      userId: accounts.userId,
      accountType: accounts.accountType,
      nativeCurrency: accounts.nativeCurrency,
      isPortemonnaie: accounts.isPortemonnaie,
    })
    .from(accounts)
    .where(
      and(
        eq(accounts.id, accountId),
        ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
      ),
    )
    .for("update");
  if (wallet?.accountType !== "bank_cash") {
    throw new DomainError("NOT_FOUND", { httpStatus: 404 });
  }
  if (!wallet.isPortemonnaie) {
    const [link] = await db
      .select({ id: cashWalletLinks.id })
      .from(cashWalletLinks)
      .where(
        and(
          eq(cashWalletLinks.userId, wallet.userId),
          eq(cashWalletLinks.walletAccountId, wallet.id),
        ),
      )
      .limit(1);
    if (!link) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
  }
  if ((wallet.nativeCurrency ?? "EUR").trim().toUpperCase() !== "EUR") {
    throw new DomainError("PORTEMONNAIE_NOT_CASH", { httpStatus: 409 });
  }
  await assertCashWalletWriteAllowed(db, {
    actorUserId: scope.actorUserId,
    personFilter,
    memberUserIds: scope.memberUserIds,
    accountId: wallet.id,
  });
  if (
    !canWriteHouseholdLedgerRow({
      actorUserId: scope.actorUserId,
      actorRole: scope.role,
      rowUserId: wallet.userId,
      filter: scope.filter,
    })
  ) {
    throw new HouseholdWriteAccessError();
  }
  return { id: wallet.id, userId: wallet.userId };
}

async function loadEditableRow(
  db: CaptainDb,
  scope: HouseholdLedgerScope,
  personFilter: HouseholdPersonFilter,
  entryId: string,
) {
  const [row] = await db
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      symbol: transactions.symbol,
      transactionType: transactions.transactionType,
      transactionDate: transactions.transactionDate,
      fxRate: transactions.fxRate,
      externalRef: transactions.externalRef,
      importHash: transactions.importHash,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.id, entryId),
        ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
      ),
    )
    .limit(1);
  if (!row) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
  const wallet = await lockWallet(db, scope, personFilter, row.accountId);
  const kind = cashLedgerEditKind(
    row,
    await withdrawalDepositOutlivedBooking(db, wallet.userId, row.externalRef),
  );
  if (!kind) throw new DomainError("CASH_ENTRY_LOCKED", { httpStatus: 409 });
  return { row, wallet, kind };
}

/**
 * Arrivals count whatever their day, so an opening on or after the first one
 * would count that money twice.
 */
async function assertOpeningBeforeMovements(
  db: CaptainDb,
  wallet: { id: string; userId: string },
  date: string,
): Promise<void> {
  const [first] = await db
    .select({ date: min(transactions.transactionDate) })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, wallet.userId),
        eq(transactions.accountId, wallet.id),
        ne(transactions.transactionType, "opening_balance"),
      ),
    );
  if (first?.date && date >= normalizeLedgerEventDate(first.date)) {
    throw new DomainError("CASH_OPENING_AFTER_MOVEMENT", { httpStatus: 409 });
  }
}

/** EUR to the portfolio currency. The stored rate stands while the day does. */
async function baseRate(
  db: CaptainDb,
  userId: string,
  date: string,
  stored: { date: string; fxRate: string | number | null },
): Promise<number> {
  const rate = Number(stored.fxRate);
  if (stored.date === date && Number.isFinite(rate) && rate > 0) return rate;
  const [profile] = await db
    .select({ baseCurrency: profiles.baseCurrency })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);
  const base =
    profile?.baseCurrency?.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  return base === "EUR" ? 1 : getHistoricalFxRate("EUR", base, date);
}

async function settleWallet(
  db: CaptainDb,
  wallet: { id: string; userId: string },
): Promise<void> {
  await assertDesignatedPortemonnaieNonNegative(db, wallet.userId, [wallet.id]);
  await refreshWalletHoldingWithDb(db, wallet.userId, wallet.id);
}

async function afterWrite(
  actorUserId: string,
  action: "logbook.create" | "logbook.update" | "logbook.delete",
  written: { userId: string; accountId: string; entryId: string | null },
): Promise<void> {
  await recordOpsEvent({
    action,
    userId: actorUserId,
    entityType: "transaction",
    entityId: written.entryId ?? written.accountId,
    metadata: {
      accountId: written.accountId,
      surface: "cash",
      dataUserId: written.userId,
    },
  });
  await revalidateFleetBridgeCachesForActorAndOwner(
    actorUserId,
    written.userId,
  );
}

/** First opening of a wallet. A wallet that has one is edited, not replaced. */
export async function addCashOpening(
  actorUserId: string,
  input: { walletAccountId: string; amount: number; date: string },
  personFilter: HouseholdPersonFilter = { kind: "all" },
  options?: { locale?: CaptainLocale },
): Promise<void> {
  assertLedgerInput("opening", input);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const written = await withHouseholdLedgerWrite(scope, async (db) => {
    const wallet = await lockWallet(
      db,
      scope,
      personFilter,
      input.walletAccountId,
    );
    const prior = await readCanonicalCashOpeningBalance(
      db,
      wallet.userId,
      wallet.id,
      "EUR",
    );
    // A 0 opening is not on the tape, so the page offers "add" for it.
    if (prior && round2(prior.quantity) !== 0) {
      throw new DomainError("CASH_OPENING_EXISTS", { httpStatus: 409 });
    }
    await assertOpeningBeforeMovements(db, wallet, input.date);
    await applyCashBalanceSnapshotInTx(
      db,
      scope,
      {
        accountId: wallet.id,
        balanceEur: round2(input.amount),
        asOfDate: input.date,
        force: true,
      },
      { locale: options?.locale },
    );
    await settleWallet(db, wallet);
    return { userId: wallet.userId, accountId: wallet.id, entryId: null };
  });
  await afterWrite(scope.actorUserId, "logbook.create", written);
}

/** Amount and day of one opening or hand-typed movement. */
export async function updateCashLedgerEntry(
  actorUserId: string,
  input: { entryId: string; amount: number; date: string },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<void> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const written = await withHouseholdLedgerWrite(scope, async (db) => {
    const { row, wallet, kind } = await loadEditableRow(
      db,
      scope,
      personFilter,
      input.entryId,
    );
    if (kind === "remove") {
      throw new DomainError("CASH_ENTRY_LOCKED", { httpStatus: 409 });
    }
    assertLedgerInput(kind, input);
    const storedDate = normalizeLedgerEventDate(row.transactionDate);
    if (kind === "opening" && input.date !== storedDate) {
      await assertOpeningBeforeMovements(db, wallet, input.date);
    }
    const amount = round2(input.amount);
    const fxRate = await baseRate(db, wallet.userId, input.date, {
      date: storedDate,
      fxRate: row.fxRate,
    });
    await db
      .update(transactions)
      .set({
        transactionDate: input.date,
        quantity: String(amount),
        // An opening is stored at price 1, a movement at its unit value.
        price: kind === "opening" ? "1" : String(fxRate),
        amount: String(amount),
        amountEur: String(amount * fxRate),
        currency: "EUR",
        fxRate: String(fxRate),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(transactions.id, row.id),
          eq(transactions.userId, wallet.userId),
        ),
      );
    await settleWallet(db, wallet);
    return { userId: wallet.userId, accountId: wallet.id, entryId: row.id };
  });
  await afterWrite(scope.actorUserId, "logbook.update", written);
}

/** Not for an opening, which is set to 0 instead. */
export async function deleteCashLedgerEntry(
  actorUserId: string,
  entryId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<void> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const written = await withHouseholdLedgerWrite(scope, async (db) => {
    const { row, wallet, kind } = await loadEditableRow(
      db,
      scope,
      personFilter,
      entryId,
    );
    if (kind === "opening") {
      throw new DomainError("CASH_ENTRY_LOCKED", { httpStatus: 409 });
    }
    await db
      .delete(transactions)
      .where(
        and(
          eq(transactions.id, row.id),
          eq(transactions.userId, wallet.userId),
        ),
      );
    await settleWallet(db, wallet);
    return { userId: wallet.userId, accountId: wallet.id, entryId: row.id };
  });
  await afterWrite(scope.actorUserId, "logbook.delete", written);
}
