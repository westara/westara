import "server-only";

import { and, eq } from "drizzle-orm";
import { inferAggregationKindFromProductName } from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { bankImportFullIbanMatches } from "@/lib/captain/accounts/account-iban-shared";
import { revealStoredAccountIban } from "@/lib/captain/accounts/accounts-iban-match";
import { bankImportIbanProductKind } from "@/lib/captain/budget/bank-import-card-signal-shared";
import { bankImportAccountProductKind } from "@/lib/captain/budget/budget-import-label-shared";
import {
  readCanonicalCashOpeningBalance,
  rebuildAllHoldings,
  rebuildAllHoldingsWithDb,
  upsertOpeningBalanceTransaction,
} from "@/lib/captain/fleet/holdings-projection";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { getHistoricalFxRate } from "@/lib/captain/fx/fx-service";
import {
  DEFAULT_PORTFOLIO_BASE,
  isFxRateMissingError,
} from "@/lib/captain/fx/fx-shared";
import type { CashOpeningNotesKind } from "@/lib/captain/import/cash-opening-notes-shared";
import { formatCashOpeningLogbookNotes } from "@/lib/captain/import/cash-opening-notes-shared";
import { CashSnapshotError } from "@/lib/captain/import/cash-snapshot-errors-shared";
import { cashSnapshotHostOk } from "@/lib/captain/import/cash-snapshot-host-shared";
import {
  formatImportCashBalanceUpdatedForLocale,
  formatImportCashLogbookNameForLocale,
  formatImportCashLogbookNotesForLocale,
  formatImportCashOpeningPreviousForLocale,
} from "@/lib/captain/import/import-copy-server";
import { applyCachedPricesInDb } from "@/lib/captain/pricing/price-service";
import type { CaptainDb } from "@/lib/db";
import { profiles } from "@/lib/db/auth-schema";
import { accounts } from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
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
import { logger } from "@/lib/logger";

export type CashSnapshotInput = {
  accountId: string;
  balanceEur: number;
  asOfDate: string;
  notes?: string | null;
  /**
   * When notes omitted, localized default for this source.
   * Bank-statement Fleet cash uses `statement_closing`; Import snapshot uses `snapshot`.
   */
  notesKind?: CashOpeningNotesKind;
  /**
   * `cash` is Giro only. `membership` writes the same opening on a
   * membership shell (or a leftover `other` row) so the share has a value.
   */
  balanceHost?: "cash" | "membership";
  /** Captain confirmed an older as-of. Holen sync never sets this. */
  force?: boolean;
  /**
   * IBAN of the bank statement behind this closing balance (bank import
   * only). A card statement (IBAN card signal) never stamps a non-card
   * account, whatever the row count (#392 S2-3).
   */
  statementIban?: string | null;
  /**
   * Set only when the import switch was on because of the CLBD default
   * (card 353242427), never for a manual on. Then `statementIban` must equal
   * the account's stored full IBAN, else `ibanNotMatched` and nothing is written.
   */
  requireFullIbanMatch?: boolean;
};

export type CashSnapshotResult = {
  accountId: string;
  balanceEur: number;
  asOfDate: string;
  message: string;
  /** The snapshot this write replaced (null: first snapshot). For Undo. */
  previous?: CashSnapshotPrevious | null;
};

export type CashSnapshotPrevious = {
  balanceEur: number;
  asOfDate: string;
  notes: string | null;
};

/**
 * Account guards shared by the apply path and the auto-Stichtag Undo: cash
 * host only, EUR only, and no positive balance on a card account.
 */
export function assertCashSnapshotAccountGuards(
  account: { name: string; accountType: string; nativeCurrency: string | null },
  balanceEur: number,
  balanceHost: "cash" | "membership" = "cash",
): void {
  if (!cashSnapshotHostOk(balanceHost, account.accountType)) {
    throw new CashSnapshotError("cashAccountOnly");
  }
  if ((account.nativeCurrency ?? "EUR").trim().toUpperCase() !== "EUR") {
    throw new CashSnapshotError("cashAccountNotEur");
  }
  // Giro CAMT / last-4 glue must not stamp a Kreditkartenkonto with Giro cash.
  if (
    balanceHost !== "membership" &&
    inferAggregationKindFromProductName(account.name) === "card" &&
    balanceEur > 0
  ) {
    throw new CashSnapshotError("cardAccountNotPositive");
  }
}

/**
 * Core cash-opening write inside an existing `withHouseholdLedgerWrite`
 * transaction. Shared between `applyCashBalanceSnapshot` and the atomic
 * Day-0 first-balance account creation so money math is never duplicated.
 */
export async function applyCashBalanceSnapshotInTx(
  db: CaptainDb,
  scope: HouseholdLedgerScope,
  input: CashSnapshotInput,
  options?: { locale?: CaptainLocale },
): Promise<{
  userId: string;
  asOfDate: string;
  prior: Awaited<ReturnType<typeof readCanonicalCashOpeningBalance>>;
}> {
  const locale = options?.locale ?? "en";
  // 0 clears cash; negative is Giro overdraft (Dispositionskredit).
  if (!Number.isFinite(input.balanceEur)) {
    throw new CashSnapshotError("balanceMustBePositive");
  }

  const asOfDate = input.asOfDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
    throw new CashSnapshotError("dateMustBeIso");
  }

  const [account] = await db
    .select({
      id: accounts.id,
      userId: accounts.userId,
      name: accounts.name,
      accountType: accounts.accountType,
      nativeCurrency: accounts.nativeCurrency,
      householdId: accounts.householdId,
      iban: accounts.iban,
    })
    .from(accounts)
    .where(
      and(
        eq(accounts.id, input.accountId),
        ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
      ),
    )
    // Concurrent cash-opening writes serialize on the account row (it
    // always exists, even before a first opening does), so the second
    // write re-reads the committed opening and the stale guard sees it.
    .for("update");

  if (!account) {
    throw new CashSnapshotError("accountNotFound");
  }
  if (
    !canWriteHouseholdLedgerRow({
      actorUserId: scope.actorUserId,
      actorRole: scope.role,
      rowUserId: account.userId,
      filter: scope.filter,
    })
  ) {
    throw new HouseholdWriteAccessError();
  }
  const userId = account.userId;
  const balanceHost = input.balanceHost ?? "cash";
  assertCashSnapshotAccountGuards(account, input.balanceEur, balanceHost);
  // The reverse, server-side: a card statement must not set Giro cash.
  if (
    balanceHost !== "membership" &&
    bankImportIbanProductKind(input.statementIban) === "card" &&
    bankImportAccountProductKind(account) !== "card"
  ) {
    throw new CashSnapshotError("cardStatementOnGiro");
  }
  // The CLBD default only stands on a full-IBAN match (last 4 is shared
  // by Giro and card). A manual on does not send the flag.
  if (
    input.requireFullIbanMatch === true &&
    !bankImportFullIbanMatches(
      input.statementIban,
      await revealStoredAccountIban(account),
    )
  ) {
    throw new CashSnapshotError("ibanNotMatched");
  }

  const prior = await readCanonicalCashOpeningBalance(
    db,
    userId,
    input.accountId,
    "EUR",
  );
  if (
    prior?.transactionDate &&
    asOfDate < prior.transactionDate &&
    input.force !== true
  ) {
    throw new CashSnapshotError("staleAsOf");
  }

  const baseNotes =
    input.notes?.trim() ||
    formatImportCashLogbookNotesForLocale(
      locale,
      input.notesKind ?? "snapshot",
    );
  const notes = prior
    ? formatCashOpeningLogbookNotes({
        baseLabel: baseNotes,
        detail: formatImportCashOpeningPreviousForLocale(locale, {
          amount: prior.quantity,
          date: prior.transactionDate,
        }),
      })
    : baseNotes;

  const [profile] = await db
    .select({ baseCurrency: profiles.baseCurrency })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);
  const base =
    profile?.baseCurrency?.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  let fxRate: number;
  try {
    fxRate = await getHistoricalFxRate("EUR", base, asOfDate);
  } catch (err) {
    if (!isFxRateMissingError(err)) throw err;
    logger.warn("cash_snapshot.fx_missing", {
      accountId: input.accountId,
      base,
      asOfDate,
    });
    throw new CashSnapshotError("fxRateMissing");
  }
  const signedBalance =
    balanceHost === "membership"
      ? Math.abs(input.balanceEur)
      : input.balanceEur;
  const amountBase = signedBalance * fxRate;

  await upsertOpeningBalanceTransaction(db, userId, {
    accountId: input.accountId,
    symbol: "EUR",
    name: formatImportCashLogbookNameForLocale(locale),
    quantity: signedBalance,
    avgCost: 1,
    transactionDate: asOfDate,
    notes,
    fxRate,
    amountBase,
  });

  await rebuildAllHoldingsWithDb(db, userId);
  await applyCachedPricesInDb(db, userId);
  return { userId, asOfDate, prior };
}

export async function applyCashBalanceSnapshot(
  actorUserId: string,
  input: CashSnapshotInput,
  options?: { locale?: CaptainLocale; personFilter?: HouseholdPersonFilter },
): Promise<CashSnapshotResult> {
  const locale = options?.locale ?? "en";
  // 0 clears cash; negative is Giro overdraft (Dispositionskredit).
  if (!Number.isFinite(input.balanceEur)) {
    throw new CashSnapshotError("balanceMustBePositive");
  }

  const asOfDate = input.asOfDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
    throw new CashSnapshotError("dateMustBeIso");
  }

  const personFilter = options?.personFilter ?? { kind: "all" };
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  assertLedgerWriteUserId(scope);
  if (scope.filterUserIds.length === 0) {
    throw new CashSnapshotError("accountNotFound");
  }

  const { userId, prior: priorSnapshot } = await withHouseholdLedgerWrite(
    scope,
    (db) => applyCashBalanceSnapshotInTx(db, scope, input, { locale }),
  );

  // Never set silently (card 353242427): old, new and difference in the log.
  // The logbook note already carries the previous figure for the captain.
  logger.info("cash_snapshot.applied", {
    accountId: input.accountId,
    source: input.notesKind ?? "snapshot",
    asOfDate,
    balanceEur: input.balanceEur,
    previousAsOf: priorSnapshot?.transactionDate ?? null,
    previousBalanceEur: priorSnapshot?.quantity ?? null,
    differenceEur:
      priorSnapshot != null
        ? Math.round((input.balanceEur - priorSnapshot.quantity) * 100) / 100
        : null,
    forced: input.force === true,
  });

  // Read-your-own-writes: bank-import Fleet cash + cash snapshot both land here.
  // Without this, Bridge/bar can keep prior cash + missing as-of for ~30s.
  await revalidateFleetBridgeCachesForActorAndOwner(actorUserId, userId);

  return {
    accountId: input.accountId,
    balanceEur: input.balanceEur,
    asOfDate,
    message: formatImportCashBalanceUpdatedForLocale(locale, input.balanceEur),
    previous: priorSnapshot
      ? {
          balanceEur: priorSnapshot.quantity,
          asOfDate: priorSnapshot.transactionDate,
          notes: priorSnapshot.notes,
        }
      : null,
  };
}

/** Same Holdings rebuild + cache bust as a cash snapshot, without writing Activity. */
export async function rebuildHoldingsFromActivityAndBustCaches(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<void> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  await rebuildAllHoldings(actorUserId, personFilter);
  await revalidateFleetBridgeCachesForActorAndOwner(actorUserId, userId);
}
