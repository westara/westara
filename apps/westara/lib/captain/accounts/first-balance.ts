import "server-only";

import { and, eq, sql } from "drizzle-orm";

import {
  type AccountSettingsRow,
  FIRST_BALANCE_IDEMPOTENCY_REF_PREFIX,
} from "@/lib/captain/accounts/accounts-settings-shared";
import {
  accountCreateContext,
  insertAccountSettingsInDb,
} from "@/lib/captain/accounts/accounts-settings-write";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import { readCanonicalCashOpeningBalance } from "@/lib/captain/fleet/holdings-projection";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import {
  applyCashBalanceSnapshotInTx,
  type CashSnapshotResult,
} from "@/lib/captain/import/cash-snapshot";
import { CashSnapshotError } from "@/lib/captain/import/cash-snapshot-errors-shared";
import { formatImportCashBalanceUpdatedForLocale } from "@/lib/captain/import/import-copy-server";
import { accounts } from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import type { CaptainLocale } from "@/lib/i18n/config";
import { logger } from "@/lib/logger";

export type FirstBalanceInput = {
  name: string;
  balanceEur: number;
  asOfDate: string;
  /** Client-generated key so retrying after a lost response never duplicates the account. */
  idempotencyKey: string;
  color?: string;
};

export type FirstBalanceResult = {
  account: Pick<AccountSettingsRow, "id" | "name" | "accountType">;
  result: CashSnapshotResult;
  created: boolean;
};

function buildIdempotencyExternalRef(key: string): string {
  const cleaned = key.trim().slice(0, 96);
  return `${FIRST_BALANCE_IDEMPOTENCY_REF_PREFIX}${cleaned}`;
}

/**
 * Atomically create the first EUR current account and write today's opening
 * balance in a single Postgres transaction.
 *
 * - If the balance write fails, the entire transaction rolls back and no €0
 *   account row remains.
 * - If a client retries with the same `idempotencyKey` after a lost response
 *   (sequentially or concurrently), an advisory lock serializes the attempt
 *   so the existing account is reused without duplicating rows or overwriting
 *   identical opening-balance notes.
 */
export async function createFirstBalanceAccount(
  actorUserId: string,
  input: FirstBalanceInput,
  options?: {
    locale?: CaptainLocale;
    personFilter?: HouseholdPersonFilter;
    /** Injectable in tests to exercise rollback on balance-write failure. */
    applySnapshotInTx?: typeof applyCashBalanceSnapshotInTx;
  },
): Promise<FirstBalanceResult> {
  const locale = options?.locale ?? "en";
  if (!Number.isFinite(input.balanceEur)) {
    throw new CashSnapshotError("balanceMustBePositive");
  }
  const asOfDate = input.asOfDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
    throw new CashSnapshotError("dateMustBeIso");
  }

  await assertCanWriteCaptainData(actorUserId);

  const personFilter = options?.personFilter ?? { kind: "all" };
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const context = await accountCreateContext(userId, "bank_cash");
  const externalRef = buildIdempotencyExternalRef(input.idempotencyKey);
  const applySnapshot =
    options?.applySnapshotInTx ?? applyCashBalanceSnapshotInTx;

  const outcome = await withHouseholdLedgerWrite(scope, async (db) => {
    // Serialize concurrent retries with the same idempotencyKey even when no
    // account row exists yet (SELECT ... FOR UPDATE locks 0 rows on empty set).
    await db.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${userId}:${externalRef}`}, 0))`,
    );

    const [existing] = await db
      .select({
        id: accounts.id,
        name: accounts.name,
        accountType: accounts.accountType,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          eq(accounts.externalAccountId, externalRef),
        ),
      )
      .limit(1)
      .for("update");

    let account: Pick<AccountSettingsRow, "id" | "name" | "accountType">;
    let created = false;
    if (existing) {
      account = {
        id: existing.id,
        name: existing.name,
        accountType: existing.accountType as AccountSettingsRow["accountType"],
      };
      // Exact idempotent replay: preserve the original opening balance & notes
      // instead of appending a spurious "Previously …" note on lost-response retry.
      const prior = await readCanonicalCashOpeningBalance(
        db,
        userId,
        account.id,
        "EUR",
      );
      if (
        prior &&
        Math.abs(prior.quantity - input.balanceEur) < 1e-6 &&
        prior.transactionDate === asOfDate
      ) {
        return {
          account,
          created: false,
          snap: { userId, asOfDate, prior: null },
        };
      }
    } else {
      const inserted = await insertAccountSettingsInDb(db, userId, context, {
        name: input.name,
        accountType: "bank_cash",
        nativeCurrency: "EUR",
        color: input.color,
        externalRef,
      });
      account = {
        id: inserted.id,
        name: inserted.name,
        accountType: inserted.accountType,
      };
      created = true;
    }

    const snap = await applySnapshot(
      db,
      scope,
      {
        accountId: account.id,
        balanceEur: input.balanceEur,
        asOfDate,
        notesKind: "snapshot",
      },
      { locale },
    );

    return { account, created, snap };
  });

  if (outcome.created) {
    await recordStaffDomainMutation({
      actorUserId: scope.actorUserId,
      action: "data.account.create",
      entityType: "account",
      entityId: outcome.account.id,
      metadata: {
        accountType: outcome.account.accountType,
        dataUserId: userId,
      },
    });
  }

  logger.info("cash_snapshot.applied", {
    accountId: outcome.account.id,
    source: "snapshot",
    asOfDate,
    balanceEur: input.balanceEur,
    previousAsOf: outcome.snap.prior?.transactionDate ?? null,
    previousBalanceEur: outcome.snap.prior?.quantity ?? null,
    differenceEur:
      outcome.snap.prior != null
        ? Math.round((input.balanceEur - outcome.snap.prior.quantity) * 100) /
          100
        : null,
    forced: false,
    atomicFirstBalance: true,
    created: outcome.created,
  });

  await revalidateFleetBridgeCachesForActorAndOwner(actorUserId, userId);

  return {
    account: outcome.account,
    created: outcome.created,
    result: {
      accountId: outcome.account.id,
      balanceEur: input.balanceEur,
      asOfDate,
      message: formatImportCashBalanceUpdatedForLocale(
        locale,
        input.balanceEur,
      ),
      previous: outcome.snap.prior
        ? {
            balanceEur: outcome.snap.prior.quantity,
            asOfDate: outcome.snap.prior.transactionDate,
            notes: outcome.snap.prior.notes,
          }
        : null,
    },
  };
}
