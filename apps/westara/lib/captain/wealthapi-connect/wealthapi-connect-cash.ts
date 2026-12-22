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
import { resolveTransactionBaseAmounts } from "@/lib/captain/reports/transaction-fx-shared";
import { listWealthApiAccounts } from "@/lib/captain/wealthapi-connect/wealthapi-client";
import { profiles } from "@/lib/db/auth-schema";
import { accounts, wealthapiConnectCashAccounts } from "@/lib/db/domain-schema";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import { householdPersonWriteFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

export type WealthapiCashSyncResult = { updated: number; created: number };

async function insertChildMap(
  db: CaptainDb,
  input: {
    userId: string;
    connectionId: string;
    accountId: string;
    vendorAccountId: string;
    currency: string;
  },
): Promise<string | null> {
  try {
    await db.insert(wealthapiConnectCashAccounts).values(input);
    return input.accountId;
  } catch (err) {
    if (!isPostgresUniqueViolation(err)) throw err;
    const [existing] = await db
      .select({ accountId: wealthapiConnectCashAccounts.accountId })
      .from(wealthapiConnectCashAccounts)
      .where(
        and(
          eq(wealthapiConnectCashAccounts.connectionId, input.connectionId),
          eq(
            wealthapiConnectCashAccounts.vendorAccountId,
            input.vendorAccountId,
          ),
        ),
      )
      .limit(1);
    return existing?.accountId ?? null;
  }
}

function cashShellName(
  brand: string,
  currency: string,
  taken: string[],
): string {
  const base = `${brand} · ${currency}`;
  if (!taken.includes(base)) return base;
  let n = 2;
  let name = `${base} · ${n}`;
  while (taken.includes(name)) {
    n += 1;
    name = `${base} · ${n}`;
  }
  return name;
}

export async function syncWealthapiCashAccounts(input: {
  userId: string;
  connectionId: string;
  depotAccountId: string;
  accessToken: string;
  bankConnectionId: string | null;
  brandLabel: string;
}): Promise<WealthapiCashSyncResult> {
  if (!input.bankConnectionId) return { updated: 0, created: 0 };
  const remotes = (
    await listWealthApiAccounts({
      accessToken: input.accessToken,
      bankConnectionId: input.bankConnectionId,
    })
  ).filter((row) => row.type === "02_cash");
  if (remotes.length === 0) return { updated: 0, created: 0 };

  const filter = householdPersonWriteFilter(input.userId);
  const scope = await resolveHouseholdLedgerScope(input.userId, filter);
  const asOf = new Date().toISOString().slice(0, 10);

  const ctx = await withHouseholdLedgerDb(scope, async (db) => {
    const maps = await db
      .select()
      .from(wealthapiConnectCashAccounts)
      .where(eq(wealthapiConnectCashAccounts.connectionId, input.connectionId));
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
  const mapByVendor = new Map(
    ctx.maps.map((m) => [m.vendorAccountId, m] as const),
  );

  for (const remote of remotes) {
    const currency = (remote.currency || "EUR").toUpperCase().slice(0, 3);
    let accountId = mapByVendor.get(remote.id)?.accountId ?? null;
    if (!accountId) {
      const name = cashShellName(input.brandLabel, currency, taken);
      const shell = await createAccountSettings(
        input.userId,
        {
          name,
          accountType: "bank_cash",
          nativeCurrency: currency,
          institutionName: input.brandLabel,
          ownerLabel: ctx.ownerLabel,
        },
        filter,
      );
      taken.push(name);
      created += 1;
      accountId = shell.id;
    }
    const mappedId = await withHouseholdLedgerWrite(scope, async (db) => {
      const id = await insertChildMap(db, {
        userId: input.userId,
        connectionId: input.connectionId,
        accountId: accountId as string,
        vendorAccountId: remote.id,
        currency,
      });
      if (!id) return null;
      await snapshotCash(db, {
        userId: input.userId,
        accountId: id,
        quantity: remote.balance ?? 0,
        asOf,
        currency,
        baseCurrency: ctx.baseCurrency,
        brand: input.brandLabel,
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
    baseCurrency: string;
    brand: string;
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
    logger.warn("wealthapi_connect.cash_fx_missing", {
      accountId: input.accountId,
      currency: input.currency,
      asOf: input.asOf,
    });
    return;
  }
  await upsertOpeningBalanceTransaction(db, input.userId, {
    accountId: input.accountId,
    symbol: "CASH",
    name: `${input.brand} cash`,
    quantity: input.quantity,
    avgCost: 1,
    transactionDate: input.asOf,
    fxRate: resolved.fxRate,
    amountBase: resolved.amountBase,
  });
}
