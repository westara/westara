import "server-only";

import { and, eq } from "drizzle-orm";
import { isFiatAccountCurrency } from "@/lib/captain/accounts/account-currency-shared";
import { syncAccountConnectionStatusFromLiveSources } from "@/lib/captain/accounts/account-link-extras";
import {
  type EtoroClientKeys,
  fetchEtoroCryptoBalances,
  fetchEtoroCryptoBalancesList,
} from "@/lib/captain/etoro-connect/etoro-client";
import {
  combineEtoroCashSkipReasons,
  type EtoroCashSkipReason,
  etoroCashUniqueDisplayName,
} from "@/lib/captain/etoro-connect/etoro-connect-cash-shared";
import {
  type EtoroCashSyncResult,
  emptyCashResult,
  fetchJsonOrSkip,
  insertChildVendorMap,
  todayIso,
} from "@/lib/captain/etoro-connect/etoro-connect-child-shell";
import {
  type EtoroCryptoWallet,
  parseEtoroCryptoWallets,
  pickLeftoverEtoroCryptoShell,
  shouldCreateEtoroCryptoShell,
} from "@/lib/captain/etoro-connect/etoro-connect-crypto-shared";
import { upsertOpeningBalanceTransaction } from "@/lib/captain/fleet/holdings-projection";
import { getHistoricalFxRate } from "@/lib/captain/fx/fx-service";
import {
  DEFAULT_PORTFOLIO_BASE,
  isFxRateMissingError,
} from "@/lib/captain/fx/fx-shared";
import {
  CASH_OPENING_NOTES_FALLBACK,
  formatCashOpeningLogbookNotes,
} from "@/lib/captain/import/cash-opening-notes-shared";
import { activitySymbolsThatCanOpenHoldings } from "@/lib/captain/import/import-symbol-quota-shared";
import { profiles } from "@/lib/db/auth-schema";
import { accounts, etoroConnectCashAccounts } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import { assertSymbolQuotaForSymbols } from "@/lib/entitlements/symbol-quota";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import { householdPersonWriteFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

async function loadEtoroCryptoRows(
  keys: EtoroClientKeys,
  deadlineMs?: number,
): Promise<{ rows: EtoroCryptoWallet[]; skip: EtoroCashSkipReason | null }> {
  const skips: EtoroCashSkipReason[] = [];
  const overBudget = () => deadlineMs != null && Date.now() >= deadlineMs;
  if (overBudget()) return { rows: [], skip: "error" };

  const byType = await fetchJsonOrSkip("balances_crypto", () =>
    fetchEtoroCryptoBalances(keys),
  );
  let rows = byType.ok
    ? parseEtoroCryptoWallets(byType.payload, { assumeCrypto: true })
    : [];
  if (!byType.ok) skips.push(byType.skip);
  const typeSkip = byType.ok ? null : byType.skip;
  if (rows.length === 0 && !overBudget() && typeSkip !== "scope") {
    const list = await fetchJsonOrSkip("balances_crypto_list", () =>
      fetchEtoroCryptoBalancesList(keys),
    );
    if (list.ok) rows = parseEtoroCryptoWallets(list.payload);
    else skips.push(list.skip);
  }

  const anyConfirmed = rows.some((row) => row.amountConfirmed);
  if (rows.length === 0 || !anyConfirmed) {
    return { rows, skip: combineEtoroCashSkipReasons(skips) };
  }
  return { rows, skip: null };
}

async function applyCryptoShellSnapshot(
  db: CaptainDb,
  input: {
    userId: string;
    accountId: string;
    row: EtoroCryptoWallet;
    asOfDate: string;
    baseCurrency: string;
  },
): Promise<boolean> {
  const [acct] = await db
    .select({
      accountType: accounts.accountType,
    })
    .from(accounts)
    .where(
      and(eq(accounts.id, input.accountId), eq(accounts.userId, input.userId)),
    )
    .limit(1);
  if (!acct) return false;
  if (acct.accountType !== "btc_exchange") return false;
  if (!input.row.amountConfirmed) return false;

  await snapshotCryptoShell(db, {
    userId: input.userId,
    accountId: input.accountId,
    symbol: input.row.symbol,
    quantity: input.row.quantity,
    fiatValue: input.row.fiatValue,
    fiatCurrency: input.row.fiatCurrency,
    asOfDate: input.asOfDate,
    baseCurrency: input.baseCurrency,
  });
  await syncAccountConnectionStatusFromLiveSources(
    db,
    input.userId,
    input.accountId,
  );
  return true;
}

async function snapshotCryptoShell(
  db: CaptainDb,
  input: {
    userId: string;
    accountId: string;
    symbol: string;
    quantity: number;
    fiatValue: number | null;
    fiatCurrency: string | null;
    asOfDate: string;
    baseCurrency: string;
  },
): Promise<void> {
  const fiatCcy = input.fiatCurrency?.trim().toUpperCase() ?? "";
  const fiatValue = input.fiatValue;
  const hasFiat =
    fiatValue != null &&
    Number.isFinite(fiatValue) &&
    isFiatAccountCurrency(fiatCcy);
  let fxRate = 1;
  if (hasFiat) {
    try {
      fxRate = await getHistoricalFxRate(
        fiatCcy,
        input.baseCurrency,
        input.asOfDate,
      );
    } catch (err) {
      if (!isFxRateMissingError(err)) throw err;
      logger.warn("etoro_connect.crypto_fx_missing", {
        accountId: input.accountId,
        currency: fiatCcy,
        asOf: input.asOfDate,
      });
      return;
    }
  }
  const amountBase = hasFiat ? fiatValue * fxRate : 0;
  const avgCost =
    hasFiat && input.quantity !== 0 ? fiatValue / input.quantity : null;
  await upsertOpeningBalanceTransaction(db, input.userId, {
    accountId: input.accountId,
    symbol: input.symbol,
    name: input.symbol,
    quantity: input.quantity,
    avgCost,
    transactionDate: input.asOfDate,
    notes: formatCashOpeningLogbookNotes({
      baseLabel: CASH_OPENING_NOTES_FALLBACK.snapshot,
      detail: "eToro",
    }),
    fxRate: hasFiat ? fxRate : 1,
    amountBase,
  });
}

/**
 * Upsert BTC-exchange shells for eToro Money crypto wallets.
 * Missing money.balance:read skips — depot Holen still succeeds.
 */
export async function syncEtoroCryptoWallets(input: {
  userId: string;
  connectionId: string;
  depotAccountId: string;
  keys: EtoroClientKeys;
  deadlineMs?: number;
  pendingSymbols?: readonly string[];
}): Promise<EtoroCashSyncResult> {
  const loaded = await loadEtoroCryptoRows(
    { ...input.keys, deadlineMs: input.keys.deadlineMs ?? input.deadlineMs },
    input.deadlineMs,
  );
  const wallets = loaded.rows;
  if (wallets.length === 0) {
    logger.info("etoro_connect.crypto_empty", {
      connectionId: input.connectionId.slice(0, 8),
      skipReason: loaded.skip ?? "empty",
    });
    return emptyCashResult(loaded.skip ?? "empty");
  }
  const filter = householdPersonWriteFilter(input.userId);
  const scope = await resolveHouseholdLedgerScope(input.userId, filter);
  const asOfDate = todayIso();

  const existing = await withHouseholdLedgerDb(scope, async (db) => {
    const maps = await db
      .select({
        connectionId: etoroConnectCashAccounts.connectionId,
        vendorAccountId: etoroConnectCashAccounts.vendorAccountId,
        accountId: etoroConnectCashAccounts.accountId,
        currency: etoroConnectCashAccounts.currency,
      })
      .from(etoroConnectCashAccounts)
      .where(eq(etoroConnectCashAccounts.userId, input.userId));
    const exchangeShells = await db
      .select({
        id: accounts.id,
        name: accounts.name,
        accountType: accounts.accountType,
        institutionName: accounts.institutionName,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, input.userId),
          eq(accounts.accountType, "btc_exchange"),
        ),
      );
    const names = await db
      .select({ name: accounts.name })
      .from(accounts)
      .where(eq(accounts.userId, input.userId));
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
      exchangeShells,
      takenNames: names.map((row) => row.name),
      baseCurrency:
        profile?.baseCurrency?.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE,
      ownerLabel: depot?.ownerLabel ?? null,
    };
  });

  const connectionMaps = existing.maps.filter(
    (row) => row.connectionId === input.connectionId,
  );
  const mapByVendor = new Map(
    connectionMaps.map((row) => [row.vendorAccountId, row] as const),
  );
  const takenNames = existing.takenNames.slice();
  const takenShellIds = new Set(existing.maps.map((row) => row.accountId));
  takenShellIds.add(input.depotAccountId);
  const toCreate: EtoroCryptoWallet[] = [];
  const toSnapshot: Array<
    EtoroCryptoWallet & { accountId: string; mapAccountId: string | null }
  > = [];

  for (const row of wallets) {
    const mapped = mapByVendor.get(row.vendorAccountId);
    if (mapped) {
      toSnapshot.push({
        ...row,
        accountId: mapped.accountId,
        mapAccountId: mapped.accountId,
      });
      takenShellIds.add(mapped.accountId);
      continue;
    }
    if (row.amountConfirmed) {
      const leftoverId = pickLeftoverEtoroCryptoShell({
        symbol: row.symbol,
        shells: existing.exchangeShells,
        takenIds: takenShellIds,
      });
      if (leftoverId) {
        toSnapshot.push({
          ...row,
          accountId: leftoverId,
          mapAccountId: null,
        });
        takenShellIds.add(leftoverId);
        continue;
      }
    }
    if (!row.amountConfirmed) continue;
    if (!shouldCreateEtoroCryptoShell(row.quantity)) continue;
    toCreate.push(row);
  }

  const openedSymbols = activitySymbolsThatCanOpenHoldings(
    [...toSnapshot, ...toCreate].map((row) => ({
      symbol: row.symbol,
      transactionType: "opening_balance",
      quantity: row.quantity,
    })),
  );
  await assertSymbolQuotaForSymbols(input.userId, openedSymbols, {
    pendingSymbols: input.pendingSymbols,
  });

  let created = 0;
  if (toCreate.length > 0) {
    const { createAccountSettings } = await import("@/lib/captain/accounts");
    for (const row of toCreate) {
      const name = etoroCashUniqueDisplayName({
        currency: row.symbol,
        vendorAccountId: row.vendorAccountId,
        takenNames,
      });
      const shell = await createAccountSettings(
        input.userId,
        {
          name,
          accountType: "btc_exchange",
          nativeCurrency: existing.baseCurrency,
          institutionName: "eToro",
          ownerLabel: existing.ownerLabel,
        },
        filter,
      );
      takenNames.push(name);
      toSnapshot.push({
        ...row,
        accountId: shell.id,
        mapAccountId: null,
      });
      created += 1;
    }
  }

  const mintAfterConflict: typeof toSnapshot = [];
  let updated = 0;
  await withHouseholdLedgerWrite(scope, async (db) => {
    for (const row of toSnapshot) {
      let accountId = row.accountId;
      if (row.mapAccountId) {
        await db
          .update(etoroConnectCashAccounts)
          .set({
            vendorAccountId: row.vendorAccountId,
            currency: row.symbol,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(etoroConnectCashAccounts.connectionId, input.connectionId),
              eq(etoroConnectCashAccounts.accountId, row.mapAccountId),
              eq(etoroConnectCashAccounts.userId, input.userId),
            ),
          );
      } else {
        const mappedId = await insertChildVendorMap(db, {
          userId: input.userId,
          connectionId: input.connectionId,
          accountId,
          vendorAccountId: row.vendorAccountId,
          currency: row.symbol,
        });
        if (!mappedId) {
          mintAfterConflict.push(row);
          continue;
        }
        accountId = mappedId;
      }

      if (
        await applyCryptoShellSnapshot(db, {
          userId: input.userId,
          accountId,
          row,
          asOfDate,
          baseCurrency: existing.baseCurrency,
        })
      ) {
        updated += 1;
      }
    }
  });

  if (mintAfterConflict.length > 0) {
    const { createAccountSettings } = await import("@/lib/captain/accounts");
    const minted: typeof toSnapshot = [];
    for (const row of mintAfterConflict) {
      const name = etoroCashUniqueDisplayName({
        currency: row.symbol,
        vendorAccountId: row.vendorAccountId,
        takenNames,
      });
      const shell = await createAccountSettings(
        input.userId,
        {
          name,
          accountType: "btc_exchange",
          nativeCurrency: existing.baseCurrency,
          institutionName: "eToro",
          ownerLabel: existing.ownerLabel,
        },
        filter,
      );
      takenNames.push(name);
      minted.push({ ...row, accountId: shell.id, mapAccountId: null });
      created += 1;
    }
    await withHouseholdLedgerWrite(scope, async (db) => {
      for (const row of minted) {
        const mappedId = await insertChildVendorMap(db, {
          userId: input.userId,
          connectionId: input.connectionId,
          accountId: row.accountId,
          vendorAccountId: row.vendorAccountId,
          currency: row.symbol,
        });
        if (!mappedId) continue;
        if (
          await applyCryptoShellSnapshot(db, {
            userId: input.userId,
            accountId: mappedId,
            row,
            asOfDate,
            baseCurrency: existing.baseCurrency,
          })
        ) {
          updated += 1;
        }
      }
    });
  }

  logger.info("etoro_connect.crypto", {
    parsed: wallets.length,
    created,
    updated,
  });
  return {
    updated,
    created,
    skipReason: updated > 0 || created > 0 ? null : (loaded.skip ?? "empty"),
  };
}
