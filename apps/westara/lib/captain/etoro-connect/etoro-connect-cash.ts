import "server-only";

import { and, eq } from "drizzle-orm";
import { parseIbanForStorage } from "@/lib/captain/accounts/account-iban-shared";
import { syncAccountConnectionStatusFromLiveSources } from "@/lib/captain/accounts/account-link-extras";
import { etoroCashSnapshotNoteFromPrior } from "@/lib/captain/etoro-connect/etoro-cash-snapshot-note-shared";
import {
  type EtoroClientKeys,
  fetchEtoroCashAccountListing,
  fetchEtoroCashBalanceForAccount,
  fetchEtoroCashBalances,
  fetchEtoroCashBalancesByType,
  fetchEtoroTradingBalances,
  fetchEtoroTradingBalancesList,
} from "@/lib/captain/etoro-connect/etoro-client";
import {
  combineEtoroCashSkipReasons,
  type EtoroCashBalance,
  type EtoroCashSkipReason,
  etoroCashBalanceForVendor,
  etoroCashUniqueDisplayName,
  mergeEtoroCashSources,
  parseEtoroCashAccountListingResult,
  parseEtoroCashBalances,
  parseEtoroTradingAvailableBalances,
  pickLeftoverEtoroCashShell,
  shouldCreateEtoroCashShell,
  shouldFetchEtoroCashPerAccount,
} from "@/lib/captain/etoro-connect/etoro-connect-cash-shared";
import {
  type EtoroCashSyncResult,
  emptyCashResult,
  fetchJsonOrSkip,
  insertChildVendorMap,
  todayIso,
} from "@/lib/captain/etoro-connect/etoro-connect-child-shell";
import {
  readCanonicalCashOpeningBalance,
  upsertOpeningBalanceTransaction,
} from "@/lib/captain/fleet/holdings-projection";
import { getHistoricalFxRate } from "@/lib/captain/fx/fx-service";
import {
  DEFAULT_PORTFOLIO_BASE,
  isFxRateMissingError,
} from "@/lib/captain/fx/fx-shared";
import { formatImportCashLogbookNameForLocale } from "@/lib/captain/import/import-copy-server";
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

export type { EtoroCashSyncResult } from "@/lib/captain/etoro-connect/etoro-connect-child-shell";

const CASH_PER_ACCOUNT_CAP = 8;

async function loadEtoroCashRows(
  keys: EtoroClientKeys,
  deadlineMs?: number,
): Promise<{ rows: EtoroCashBalance[]; skip: EtoroCashSkipReason | null }> {
  const skips: EtoroCashSkipReason[] = [];
  const overBudget = () => deadlineMs != null && Date.now() >= deadlineMs;
  if (overBudget()) return { rows: [], skip: "error" };

  const tradingRes = overBudget()
    ? ({ ok: false, skip: "error" as const } as const)
    : await fetchJsonOrSkip("balances_trading", () =>
        fetchEtoroTradingBalances(keys),
      );
  let trading = tradingRes.ok
    ? parseEtoroTradingAvailableBalances(tradingRes.payload, {
        assumeTrading: true,
      })
    : [];
  if (!tradingRes.ok) skips.push(tradingRes.skip);
  const tradingSkip = tradingRes.ok ? null : tradingRes.skip;
  if (trading.length === 0 && !overBudget() && tradingSkip !== "scope") {
    const tradingList = await fetchJsonOrSkip("balances_trading_list", () =>
      fetchEtoroTradingBalancesList(keys),
    );
    if (tradingList.ok) {
      trading = parseEtoroTradingAvailableBalances(tradingList.payload);
    } else {
      skips.push(tradingList.skip);
    }
  }

  const aggregated = overBudget()
    ? ({ ok: false, skip: "error" as const } as const)
    : await fetchJsonOrSkip("balances", () => fetchEtoroCashBalances(keys));
  let balances = aggregated.ok
    ? parseEtoroCashBalances(aggregated.payload)
    : [];
  if (!aggregated.ok) skips.push(aggregated.skip);

  const listingRes = overBudget()
    ? ({ ok: false, skip: "error" as const } as const)
    : await fetchJsonOrSkip("listing", () =>
        fetchEtoroCashAccountListing(keys),
      );
  const listingParsed = listingRes.ok
    ? parseEtoroCashAccountListingResult(listingRes.payload)
    : { rows: [], droppedCurrencies: [] };
  const listing = listingParsed.rows;
  if (!listingRes.ok) skips.push(listingRes.skip);
  else if (listingParsed.droppedCurrencies.length > 0) {
    logger.info("etoro_connect.cash_currency_dropped", {
      currencies: listingParsed.droppedCurrencies,
    });
    if (listing.length === 0 && balances.length === 0 && trading.length === 0) {
      skips.push("unsupported");
    }
  }

  if (balances.length === 0 && !overBudget()) {
    const listingIds = listing.map((row) => row.vendorAccountId);
    const byType = await fetchJsonOrSkip("balances_type", () =>
      fetchEtoroCashBalancesByType(keys, listingIds),
    );
    if (byType.ok) balances = parseEtoroCashBalances(byType.payload);
    else skips.push(byType.skip);
  }

  const merged = mergeEtoroCashSources({ balances, listing, trading });
  const listingIds = new Set(listing.map((row) => row.vendorAccountId));
  const parsedBalanceIds = new Set(balances.map((row) => row.vendorAccountId));
  const needAmount = merged
    .filter((row) =>
      shouldFetchEtoroCashPerAccount({
        row,
        listingIds,
        parsedBalanceIds,
      }),
    )
    .slice(0, CASH_PER_ACCOUNT_CAP);

  for (const row of needAmount) {
    if (overBudget()) {
      skips.push("error");
      break;
    }
    const one = await fetchJsonOrSkip(
      `balance:${row.vendorAccountId.slice(0, 8)}`,
      () => fetchEtoroCashBalanceForAccount(keys, row.vendorAccountId),
    );
    if (!one.ok) {
      skips.push(one.skip);
      continue;
    }
    const parsed = parseEtoroCashBalances(one.payload);
    const hit = etoroCashBalanceForVendor(
      parsed,
      row.vendorAccountId,
      row.currency,
    );
    if (hit && Number.isFinite(hit.available)) {
      row.available = hit.available;
      row.frozenCash = hit.frozenCash ?? 0;
      row.amountConfirmed = true;
    }
  }

  const anyConfirmed = merged.some((row) => row.amountConfirmed);
  if (merged.length === 0 || !anyConfirmed) {
    return { rows: merged, skip: combineEtoroCashSkipReasons(skips) };
  }
  return { rows: merged, skip: null };
}

async function snapshotCashShell(
  db: CaptainDb,
  input: {
    userId: string;
    accountId: string;
    symbol: string;
    quantity: number;
    /** Positive frozen cash already included in `quantity`. */
    reserved: number;
    asOfDate: string;
    baseCurrency: string;
  },
): Promise<void> {
  let fxRate: number;
  try {
    fxRate = await getHistoricalFxRate(
      input.symbol,
      input.baseCurrency,
      input.asOfDate,
    );
  } catch (err) {
    if (!isFxRateMissingError(err)) throw err;
    logger.warn("etoro_connect.cash_fx_missing", {
      accountId: input.accountId,
      currency: input.symbol,
      asOf: input.asOfDate,
    });
    return;
  }
  const prior = await readCanonicalCashOpeningBalance(
    db,
    input.userId,
    input.accountId,
    input.symbol,
  );
  const reserved =
    Number.isFinite(input.reserved) && input.reserved > 0 ? input.reserved : 0;
  await upsertOpeningBalanceTransaction(db, input.userId, {
    accountId: input.accountId,
    symbol: input.symbol,
    name: formatImportCashLogbookNameForLocale("en"),
    quantity: input.quantity,
    avgCost: 1,
    transactionDate: input.asOfDate,
    notes: etoroCashSnapshotNoteFromPrior({
      booked: input.quantity,
      reserved,
      previousQuantity: prior ? prior.quantity : null,
      previousNotes: prior?.notes ?? null,
    }),
    fxRate,
    amountBase: input.quantity * fxRate,
  });
}

async function applyCashShellSnapshot(
  db: CaptainDb,
  input: {
    userId: string;
    accountId: string;
    row: EtoroCashBalance;
    asOfDate: string;
    baseCurrency: string;
  },
): Promise<boolean> {
  const [acct] = await db
    .select({
      accountType: accounts.accountType,
      nativeCurrency: accounts.nativeCurrency,
      iban: accounts.iban,
      ibanLast4: accounts.ibanLast4,
    })
    .from(accounts)
    .where(
      and(eq(accounts.id, input.accountId), eq(accounts.userId, input.userId)),
    )
    .limit(1);
  if (!acct) return false;
  if (acct.accountType !== "bank_cash") return false;

  const patch: {
    nativeCurrency?: string;
    ibanLast4?: string | null;
    updatedAt: Date;
  } = { updatedAt: new Date() };
  if ((acct.nativeCurrency ?? "").trim().toUpperCase() !== input.row.currency) {
    patch.nativeCurrency = input.row.currency;
  }
  if (!acct.iban && !acct.ibanLast4 && input.row.iban) {
    try {
      const stored = parseIbanForStorage(input.row.iban);
      patch.ibanLast4 = stored.ibanLast4;
    } catch {
      // listing IBAN already validated; ignore persist edge cases
    }
  }
  if (patch.nativeCurrency || patch.ibanLast4) {
    await db
      .update(accounts)
      .set(patch)
      .where(
        and(
          eq(accounts.id, input.accountId),
          eq(accounts.userId, input.userId),
        ),
      );
  }

  if (!input.row.amountConfirmed) return false;

  const reservedRaw = input.row.frozenCash;
  const reserved =
    reservedRaw != null && Number.isFinite(reservedRaw) && reservedRaw > 0
      ? reservedRaw
      : 0;
  await snapshotCashShell(db, {
    userId: input.userId,
    accountId: input.accountId,
    symbol: input.row.symbol,
    quantity: input.row.available,
    reserved,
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

/**
 * Upsert Giro shells for Trading cash (spendable plus pending-order reserve)
 * and eToro Money Cash accounts.
 * Missing money.balance:read (403) skips — depot Holen still succeeds.
 */
export async function syncEtoroCashAccounts(input: {
  userId: string;
  connectionId: string;
  depotAccountId: string;
  keys: EtoroClientKeys;
  deadlineMs?: number;
}): Promise<EtoroCashSyncResult> {
  const loaded = await loadEtoroCashRows(
    { ...input.keys, deadlineMs: input.keys.deadlineMs ?? input.deadlineMs },
    input.deadlineMs,
  );
  const balances = loaded.rows;
  if (balances.length === 0) {
    logger.info("etoro_connect.cash_empty", {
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
    const cashNames = await db
      .select({
        id: accounts.id,
        name: accounts.name,
        nativeCurrency: accounts.nativeCurrency,
        iban: accounts.iban,
        institutionName: accounts.institutionName,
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
      cashShells: cashNames,
      takenNames: cashNames.map((row) => row.name),
      baseCurrency:
        profile?.baseCurrency?.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE,
      ownerLabel: depot?.ownerLabel ?? null,
    };
  });

  type CashMapRow = (typeof existing.maps)[number];
  const connectionMaps = existing.maps.filter(
    (row) => row.connectionId === input.connectionId,
  );
  const mapByVendor = new Map(
    connectionMaps.map((row) => [row.vendorAccountId, row] as const),
  );

  function findExistingMap(row: EtoroCashBalance): CashMapRow | undefined {
    const byId = mapByVendor.get(row.vendorAccountId);
    if (byId) return byId;
    if (
      row.sourceVendorAccountId &&
      row.sourceVendorAccountId !== row.vendorAccountId
    ) {
      return mapByVendor.get(row.sourceVendorAccountId);
    }
    return undefined;
  }

  const takenNames = existing.takenNames.slice();
  const takenShellIds = new Set(existing.maps.map((row) => row.accountId));
  takenShellIds.add(input.depotAccountId);
  const toCreate: EtoroCashBalance[] = [];
  const toSnapshot: Array<
    EtoroCashBalance & { accountId: string; mapAccountId: string | null }
  > = [];

  for (const row of balances) {
    const mapped = findExistingMap(row);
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
      const leftoverId = pickLeftoverEtoroCashShell({
        currency: row.currency,
        iban: row.iban,
        shells: existing.cashShells,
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
    if (!shouldCreateEtoroCashShell(row.available)) continue;
    toCreate.push(row);
  }

  const openedSymbols = activitySymbolsThatCanOpenHoldings(
    [...toSnapshot, ...toCreate].map((row) => ({
      symbol: row.symbol,
      transactionType: "opening_balance",
      quantity: row.available,
    })),
  );
  await assertSymbolQuotaForSymbols(input.userId, openedSymbols);

  let created = 0;
  if (toCreate.length > 0) {
    const { createAccountSettings } = await import("@/lib/captain/accounts");
    for (const row of toCreate) {
      const name = etoroCashUniqueDisplayName({
        currency: row.currency,
        vendorAccountId: row.vendorAccountId,
        takenNames,
      });
      const baseInput = {
        name,
        accountType: "bank_cash" as const,
        nativeCurrency: row.currency,
        institutionName: "eToro",
        ownerLabel: existing.ownerLabel,
      };
      let shell: { id: string };
      try {
        shell = await createAccountSettings(
          input.userId,
          {
            ...baseInput,
            iban: row.iban ?? undefined,
          },
          filter,
        );
      } catch (err) {
        const code = err instanceof Error ? err.message : "";
        if (code !== "INVALID_IBAN") throw err;
        shell = await createAccountSettings(input.userId, baseInput, filter);
      }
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
            currency: row.currency,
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
          currency: row.currency,
        });
        if (!mappedId) {
          mintAfterConflict.push(row);
          continue;
        }
        accountId = mappedId;
      }

      if (
        await applyCashShellSnapshot(db, {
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
        currency: row.currency,
        vendorAccountId: row.vendorAccountId,
        takenNames,
      });
      const baseInput = {
        name,
        accountType: "bank_cash" as const,
        nativeCurrency: row.currency,
        institutionName: "eToro",
        ownerLabel: existing.ownerLabel,
      };
      let shell: { id: string };
      try {
        shell = await createAccountSettings(
          input.userId,
          {
            ...baseInput,
            iban: row.iban ?? undefined,
          },
          filter,
        );
      } catch (err) {
        const code = err instanceof Error ? err.message : "";
        if (code !== "INVALID_IBAN") throw err;
        shell = await createAccountSettings(input.userId, baseInput, filter);
      }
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
          currency: row.currency,
        });
        if (!mappedId) continue;
        if (
          await applyCashShellSnapshot(db, {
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

  logger.info("etoro_connect.cash", {
    parsed: balances.length,
    created,
    updated,
  });
  return {
    updated,
    created,
    skipReason: updated > 0 || created > 0 ? null : (loaded.skip ?? "empty"),
    openedSymbols,
  };
}
