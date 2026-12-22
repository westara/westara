import "server-only";

import { and, eq } from "drizzle-orm";
import { createAccountSettings } from "@/lib/captain/accounts";
import { syncAccountConnectionStatusFromLiveSources } from "@/lib/captain/accounts/account-link-extras";
import { upsertOpeningBalanceTransaction } from "@/lib/captain/fleet/holdings-projection";
import { getHistoricalFxRate } from "@/lib/captain/fx/fx-service";
import {
  DEFAULT_PORTFOLIO_BASE,
  isFxRateMissingError,
} from "@/lib/captain/fx/fx-shared";
import type { IbkrFlexCashReport } from "@/lib/captain/ibkr-connect/ibkr-connect-ingest-shared";
import { ibkrFlexCashReportForAccount } from "@/lib/captain/ibkr-connect/ibkr-connect-ingest-shared";
import { resolveTransactionBaseAmounts } from "@/lib/captain/reports/transaction-fx-shared";
import { profiles } from "@/lib/db/auth-schema";
import { accounts, ibkrConnectCashAccounts } from "@/lib/db/domain-schema";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import { householdPersonWriteFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

export type IbkrCashSyncResult = { updated: number; created: number };

async function insertChildMap(
  db: CaptainDb,
  input: {
    userId: string;
    connectionId: string;
    accountId: string;
    currency: string;
  },
): Promise<string | null> {
  try {
    await db.insert(ibkrConnectCashAccounts).values(input);
    return input.accountId;
  } catch (err) {
    if (!isPostgresUniqueViolation(err)) throw err;
    const [existing] = await db
      .select({ accountId: ibkrConnectCashAccounts.accountId })
      .from(ibkrConnectCashAccounts)
      .where(
        and(
          eq(ibkrConnectCashAccounts.connectionId, input.connectionId),
          eq(ibkrConnectCashAccounts.currency, input.currency),
        ),
      )
      .limit(1);
    return existing?.accountId ?? null;
  }
}

function cashShellName(currency: string, taken: string[]): string {
  const base = `IBKR · ${currency}`;
  if (!taken.includes(base)) return base;
  let n = 2;
  let name = `${base} · ${n}`;
  while (taken.includes(name)) {
    n += 1;
    name = `${base} · ${n}`;
  }
  return name;
}

export async function syncIbkrCashAccounts(input: {
  userId: string;
  connectionId: string;
  depotAccountId: string;
  ibkrAccountId: string;
  cashReport: readonly IbkrFlexCashReport[];
}): Promise<IbkrCashSyncResult> {
  const remotes = ibkrFlexCashReportForAccount(
    input.cashReport,
    input.ibkrAccountId,
  );
  const nonZeroOrExisting = remotes;
  if (nonZeroOrExisting.length === 0) return { updated: 0, created: 0 };

  const filter = householdPersonWriteFilter(input.userId);
  const scope = await resolveHouseholdLedgerScope(input.userId, filter);
  const asOf = new Date().toISOString().slice(0, 10);

  const ctx = await withHouseholdLedgerDb(scope, async (db) => {
    const maps = await db
      .select()
      .from(ibkrConnectCashAccounts)
      .where(eq(ibkrConnectCashAccounts.connectionId, input.connectionId));
    const cash = await db
      .select({
        id: accounts.id,
        name: accounts.name,
        nativeCurrency: accounts.nativeCurrency,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, input.userId),
          eq(accounts.accountType, "bank_cash"),
        ),
      );
    const [profile] = await db
      .select({ baseCurrency: profiles.baseCurrency })
      .from(profiles)
      .where(eq(profiles.id, input.userId))
      .limit(1);
    const [depot] = await db
      .select({ ownerLabel: accounts.ownerLabel })
      .from(accounts)
      .where(eq(accounts.id, input.depotAccountId))
      .limit(1);
    return {
      maps,
      cash,
      taken: cash.map((r) => r.name),
      baseCurrency:
        profile?.baseCurrency?.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE,
      ownerLabel: depot?.ownerLabel ?? null,
    };
  });

  let created = 0;
  let updated = 0;
  const taken = [...ctx.taken];
  const mapByCcy = new Map(
    ctx.maps.map((m) => [m.currency.toUpperCase(), m.accountId] as const),
  );

  for (const remote of nonZeroOrExisting) {
    const currency = remote.currency.toUpperCase().slice(0, 3);
    let accountId = mapByCcy.get(currency) ?? null;
    if (!accountId && remote.settledCash === 0) continue;
    if (!accountId) {
      const name = cashShellName(currency, taken);
      const shell = await createAccountSettings(
        input.userId,
        {
          name,
          accountType: "bank_cash",
          nativeCurrency: currency,
          institutionName: "Interactive Brokers",
          ownerLabel: ctx.ownerLabel,
        },
        filter,
      );
      taken.push(name);
      created += 1;
      accountId = shell.id;
      mapByCcy.set(currency, accountId);
    }
    if (!accountId) continue;
    const childAccountId = accountId;
    const mappedId = await withHouseholdLedgerWrite(scope, async (db) => {
      const id = await insertChildMap(db, {
        userId: input.userId,
        connectionId: input.connectionId,
        accountId: childAccountId,
        currency,
      });
      if (!id) return null;
      await snapshotCash(db, {
        userId: input.userId,
        accountId: id,
        quantity: remote.settledCash,
        asOf,
        currency,
      });
      await syncAccountConnectionStatusFromLiveSources(db, input.userId, id);
      return id;
    });
    if (mappedId) updated += 1;
  }
  return { updated, created };
}

async function snapshotCash(
  db: CaptainDb,
  input: {
    userId: string;
    accountId: string;
    quantity: number;
    asOf: string;
    currency: string;
  },
): Promise<void> {
  let resolved: Awaited<ReturnType<typeof resolveTransactionBaseAmounts>>;
  try {
    resolved = await resolveTransactionBaseAmounts({
      currency: input.currency,
      transactionDate: input.asOf,
      amountNative: input.quantity,
      fee: 0,
      tax: 0,
      getHistoricalFxRate,
    });
  } catch (err) {
    if (!isFxRateMissingError(err)) throw err;
    logger.warn("ibkr_connect.cash_fx_missing", {
      accountId: input.accountId,
      currency: input.currency,
      asOf: input.asOf,
    });
    return;
  }
  await upsertOpeningBalanceTransaction(db, input.userId, {
    accountId: input.accountId,
    symbol: "CASH",
    name: "IBKR cash",
    quantity: input.quantity,
    avgCost: 1,
    transactionDate: input.asOf,
    fxRate: resolved.fxRate,
    amountBase: resolved.amountBase,
  });
}
