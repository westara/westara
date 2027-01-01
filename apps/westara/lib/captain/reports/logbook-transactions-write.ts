import "server-only";

import { and, eq } from "drizzle-orm";
import { after } from "next/server";

import { btcWalletLedgerSymbol } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";
import {
  isFiatLedgerAccountType,
  isLedgerLogbookAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import { recordOpsEvent } from "@/lib/captain/audit/ops-audit";
import { assertDesignatedPortemonnaieNonNegative } from "@/lib/captain/budget/budget-cash-floor";
import type { TransactionType } from "@/lib/captain/core/types";
import { healCrossAccountSymbolSplitsWithDb } from "@/lib/captain/fleet/holdings-account-heal";
import { rebuildHoldingForSymbol } from "@/lib/captain/fleet/holdings-projection";
import { validateStockSplitTransaction } from "@/lib/captain/ledger/stock-split-shared";
import { applyCachedPricesInDb } from "@/lib/captain/pricing/price-service";
import { bookingNeedsXbtLiveMark } from "@/lib/captain/pricing/xbt-live-shared";
import { getLogbookRowById } from "@/lib/captain/reports/logbook";
import {
  nextLogbookUpdateSymbol,
  normalizeLogbookName,
  normalizeLogbookSymbol,
  toDecimalString,
} from "@/lib/captain/reports/logbook-form-shared";
import { assertNotPortemonnaieLogbookWrite } from "@/lib/captain/reports/logbook-portemonnaie";
import type { LogbookRow } from "@/lib/captain/reports/logbook-row-shared";
import { findLogbookNearDuplicates } from "@/lib/captain/reports/logbook-transactions-duplicates";
import {
  accountExists,
  followInstrumentOnNicknameChange,
  loadAccountBooking,
  loadLinkedNameInstruments,
  persistInstrumentForSymbol,
  rebuildPositionKeys,
  resolveLedgerWriteAmounts,
  resolveTradeWriteAmounts,
  syncLinkedNamesForSymbol,
} from "@/lib/captain/reports/logbook-transactions-internal";
import {
  type CreateLogbookTransactionInput,
  PossibleDuplicateLogbookError,
  type UpdateLogbookTransactionInput,
} from "@/lib/captain/reports/logbook-transactions-types";
import { deriveLogbookUnitPrice } from "@/lib/captain/reports/logbook-unit-price-shared";
import { normalizeTransactionAmountEur } from "@/lib/captain/reports/transaction-amount-shared";
import {
  normalizeTransactionQuantity,
  openingBalanceKeepsSign,
} from "@/lib/captain/reports/transaction-quantity-shared";
import { withDeadlockRetry } from "@/lib/db/deadlock-retry";
import { holdings, transactions } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import { logger } from "@/lib/logger";
import { recordRealDataActivation } from "@/lib/onboarding/activation-analytics";

export type XbtLiveMarkRefreshTrigger =
  | "transaction_create"
  | "transaction_update"
  | "fleet_read";

/**
 * Seed the shared xbt.live row, then stamp holdings. Best-effort: a miss
 * keeps the booking and the previous mark. Call after the ledger transaction
 * commits so the tenant read sees the owner cache row and the fetch does not
 * sit on the open household transaction.
 */
export async function refreshXbtLiveMarkBestEffort(
  userId: string,
  symbols: readonly string[],
  trigger: XbtLiveMarkRefreshTrigger = "transaction_create",
): Promise<void> {
  if (!bookingNeedsXbtLiveMark(symbols)) return;
  logger.info("pricing.xbt_live.mark_refresh", { trigger });
  try {
    const { ensureXbtLiveMarkOnAdd } = await import(
      "@/lib/captain/pricing/instruments"
    );
    await ensureXbtLiveMarkOnAdd();
    const { applyCachedPricesToUserHoldings } = await import(
      "@/lib/captain/pricing/price-service"
    );
    await applyCachedPricesToUserHoldings(userId);
  } catch (error) {
    logger.warn("pricing.xbt_live.booking_mark_failed", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Promises started when `after()` is unavailable (Vitest has no request
 * scope). Production saves do not push here; they register `after()`.
 */
const scheduledXbtMarkRefreshes: Promise<void>[] = [];

/**
 * Post-commit xbt.live mark. `after()` runs it once the save response is
 * finished, so a slow fetch does not add its time to the save. Development
 * starts the same work without awaiting because `after()` may not fire in
 * `next dev`. Tests record the promise and flush it.
 */
export function scheduleXbtLiveMarkRefresh(
  userId: string,
  symbols: readonly string[],
  trigger: XbtLiveMarkRefreshTrigger,
): void {
  if (!bookingNeedsXbtLiveMark(symbols)) return;
  const run = () => refreshXbtLiveMarkBestEffort(userId, symbols, trigger);

  if (process.env.NODE_ENV === "development") {
    void run();
    return;
  }
  if (process.env.NODE_ENV === "test") {
    scheduledXbtMarkRefreshes.push(run());
    return;
  }
  try {
    after(run);
  } catch (error) {
    logger.warn("pricing.xbt_live.mark_schedule_fallback", {
      error: error instanceof Error ? error.message : String(error),
    });
    void run();
  }
}

/** Wait for marks scheduled outside a request. Production saves do not call this. */
export async function flushScheduledXbtLiveMarkRefreshes(): Promise<void> {
  const pending = scheduledXbtMarkRefreshes.splice(0);
  await Promise.all(pending);
}

/** In-transaction cache apply. The xbt.live fetch is scheduled after commit. */
async function applyBookedPrices(
  db: CaptainDb,
  userId: string,
  _symbols: readonly string[],
): Promise<void> {
  await applyCachedPricesInDb(db, userId);
}

function walletBookSymbol(
  accountType: string | null,
  network: string | null,
  fallback: string,
): string {
  return btcWalletLedgerSymbol(accountType, network) ?? fallback;
}

async function insertLogbookTransaction(
  db: CaptainDb,
  userId: string,
  input: CreateLogbookTransactionInput,
): Promise<string | null> {
  if (!(await accountExists(db, userId, input.accountId))) {
    throw new Error("ACCOUNT_NOT_FOUND");
  }
  const booking = await loadAccountBooking(db, userId, input.accountId);
  const accountType = booking.accountType;
  if (isIlliquidAccountType(accountType)) {
    throw new Error("ILLIQUID_ACCOUNT");
  }
  let symbol = walletBookSymbol(
    accountType,
    booking.network,
    normalizeLogbookSymbol(input.symbol),
  );
  if (!symbol && !isFiatLedgerAccountType(accountType ?? undefined)) {
    throw new Error("INVALID_SYMBOL");
  }
  const quantity = normalizeTransactionQuantity(
    input.transactionType,
    input.quantity,
    {
      keepOpeningSign: openingBalanceKeepsSign({
        accountType,
        symbol,
      }),
    },
  );
  if (!(Math.abs(quantity) > 0)) throw new Error("INVALID_QUANTITY");
  if (!Number.isFinite(input.amountEur)) throw new Error("INVALID_AMOUNT");

  if (input.transactionType === "stock_split") {
    const split = validateStockSplitTransaction({
      quantity,
      notes: input.notes,
      amountEur: input.amountEur,
    });
    if (!split.ok) throw new Error(split.code);
  }

  const fee = input.fee ?? 0;
  const tax = input.tax ?? 0;
  const baseAmounts = isLedgerLogbookAccountType(accountType ?? undefined)
    ? await resolveLedgerWriteAmounts(userId, {
        accountType,
        quantity,
        amountFromPayload: input.amountEur,
        currency: input.currency,
        transactionDate: input.transactionDate,
        fee,
        tax,
        fxRate: input.fxRate,
      })
    : await resolveTradeWriteAmounts(userId, {
        accountType,
        transactionType: input.transactionType,
        symbol,
        amountFromPayload: input.amountEur,
        currency: input.currency,
        transactionDate: input.transactionDate,
        fee,
        tax,
        fxRate: input.fxRate,
      });
  // Fiat ledger holdings are always the pot currency (qty is native units).
  if (isFiatLedgerAccountType(accountType ?? undefined)) {
    symbol = baseAmounts.currency;
  }
  if (!symbol) throw new Error("INVALID_SYMBOL");
  const amountEur = normalizeTransactionAmountEur(
    input.transactionType,
    baseAmounts.amountBase,
  );
  // Kurs: trades keep explicit price; ledgers always derive base÷qty (BTC unit / cash FX).
  const price = deriveLogbookUnitPrice({
    quantity,
    amountBase: Math.abs(amountEur),
    explicitPrice: isLedgerLogbookAccountType(accountType ?? undefined)
      ? null
      : input.price,
  });

  const [inserted] = await db
    .insert(transactions)
    .values({
      userId,
      accountId: input.accountId,
      symbol,
      name: normalizeLogbookName(input.name ?? ""),
      transactionType: input.transactionType,
      transactionDate: input.transactionDate,
      quantity: String(quantity),
      price: toDecimalString(price),
      amount: String(baseAmounts.amountNative),
      amountEur: String(amountEur),
      fee: toDecimalString(fee),
      tax: toDecimalString(tax),
      currency: baseAmounts.currency,
      fxRate: String(baseAmounts.fxRate),
      feeBase: toDecimalString(baseAmounts.feeBase),
      taxBase: toDecimalString(baseAmounts.taxBase),
      exchange: input.exchange?.trim() || null,
      notes: input.notes?.trim() || null,
      externalRef: input.externalRef?.trim() || null,
    })
    .returning({ id: transactions.id });

  if (inserted?.id) {
    await assertDesignatedPortemonnaieNonNegative(db, userId, [
      input.accountId,
    ]);
  }

  if (inserted?.id && !input.deferSideEffects) {
    await persistInstrumentForSymbol(
      db,
      userId,
      input.accountId,
      symbol,
      normalizeLogbookName(input.name ?? ""),
      input.instrument,
    );
    await rebuildHoldingForSymbol(db, userId, input.accountId, symbol);
    await healCrossAccountSymbolSplitsWithDb(db, userId, {
      onlySymbol: symbol,
    });
    await applyBookedPrices(db, userId, [symbol]);
  }

  return inserted?.id ?? null;
}

/** Rebuild each cash symbol once after a deferred batch insert. */
export async function finalizeLogbookAccountSymbols(
  db: CaptainDb,
  userId: string,
  rows: readonly { accountId: string; symbol: string }[],
): Promise<void> {
  const seen = new Set<string>();
  for (const row of rows) {
    const accountId = row.accountId.trim();
    const symbol = row.symbol.trim();
    if (!accountId || !symbol) continue;
    const key = `${accountId}:${symbol}`;
    if (seen.has(key)) continue;
    seen.add(key);
    await rebuildHoldingForSymbol(db, userId, accountId, symbol);
    await healCrossAccountSymbolSplitsWithDb(db, userId, {
      onlySymbol: symbol,
    });
  }
  if (seen.size > 0) {
    await applyBookedPrices(
      db,
      userId,
      rows.map((row) => row.symbol),
    );
  }
}

/** Insert inside an open household write. Skips the near-duplicate prompt. */
export async function insertLogbookTransactionInDb(
  db: CaptainDb,
  userId: string,
  input: CreateLogbookTransactionInput,
): Promise<string | null> {
  return insertLogbookTransaction(db, userId, input);
}

export async function createLogbookTransaction(
  actorUserId: string,
  input: CreateLogbookTransactionInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<LogbookRow> {
  // Person-owned books: members write as themselves. Admin/owner may write
  // another member's book only with `{ kind: "person", userId }`.
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const actorId = scope.actorUserId;

  if (!input.confirmDuplicate) {
    const matches = await findLogbookNearDuplicates(userId, {
      accountId: input.accountId,
      symbol: input.symbol,
      transactionType: input.transactionType,
      transactionDate: input.transactionDate,
      quantity: input.quantity,
      price: input.price,
    });
    if (matches.length > 0) {
      throw new PossibleDuplicateLogbookError(matches);
    }
  }

  const transactionId = await withDeadlockRetry(() =>
    withHouseholdLedgerWrite(scope, async (db) => {
      await assertNotPortemonnaieLogbookWrite(db, [input.accountId]);
      return insertLogbookTransaction(db, userId, input);
    }),
  );

  if (!transactionId) {
    throw new Error("CREATE_FAILED");
  }

  const row = await getLogbookRowById(actorId, transactionId, personFilter);
  if (!row) throw new Error("CREATE_FAILED");

  await recordOpsEvent({
    action: "logbook.create",
    userId: actorId,
    entityType: "transaction",
    entityId: transactionId,
    metadata: {
      accountId: row.accountId,
      symbol: row.symbol,
      transactionType: row.transactionType,
      dataUserId: userId,
    },
  });

  void recordRealDataActivation(actorId, "logbook");

  scheduleXbtLiveMarkRefresh(userId, [row.symbol], "transaction_create");

  return row;
}

export async function updateLogbookTransaction(
  actorUserId: string,
  transactionId: string,
  patch: UpdateLogbookTransactionInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<LogbookRow | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  const actorId = scope.actorUserId;
  let rowOwnerId: string | null = null;

  const updated = await withDeadlockRetry(() =>
    withHouseholdLedgerWrite(scope, async (db) => {
      const [existing] = await db
        .select({
          id: transactions.id,
          userId: transactions.userId,
          accountId: transactions.accountId,
          symbol: transactions.symbol,
          name: transactions.name,
          transactionType: transactions.transactionType,
          transactionDate: transactions.transactionDate,
          quantity: transactions.quantity,
          price: transactions.price,
          amount: transactions.amount,
          amountEur: transactions.amountEur,
          currency: transactions.currency,
          fxRate: transactions.fxRate,
          fee: transactions.fee,
          tax: transactions.tax,
          exchange: transactions.exchange,
          notes: transactions.notes,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.id, transactionId),
            ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          ),
        )
        .limit(1);

      if (!existing) return false;
      if (
        !canWriteHouseholdLedgerRow({
          actorUserId: scope.actorUserId,
          actorRole: scope.role,
          rowUserId: existing.userId,
          filter: scope.filter,
        })
      ) {
        throw new HouseholdWriteAccessError();
      }
      const userId = existing.userId;
      rowOwnerId = userId;

      const nextAccountId = patch.accountId ?? existing.accountId;
      if (!(await accountExists(db, userId, nextAccountId))) {
        throw new Error("ACCOUNT_NOT_FOUND");
      }
      await assertNotPortemonnaieLogbookWrite(db, [
        existing.accountId,
        nextAccountId,
      ]);

      const nextTransactionType = (patch.transactionType ??
        existing.transactionType) as TransactionType;
      const booking = await loadAccountBooking(db, userId, nextAccountId);
      const accountType = booking.accountType;
      if (isIlliquidAccountType(accountType)) {
        throw new Error("ILLIQUID_ACCOUNT");
      }
      let symbol = nextLogbookUpdateSymbol({
        accountType,
        network: booking.network,
        patchSymbol: patch.symbol,
        existingSymbol: String(existing.symbol ?? ""),
        accountChanged: nextAccountId !== existing.accountId,
      });
      const quantity = normalizeTransactionQuantity(
        nextTransactionType,
        patch.quantity ?? Number(existing.quantity),
        {
          keepOpeningSign: openingBalanceKeepsSign({
            accountType,
            symbol,
          }),
        },
      );
      if (!(Math.abs(quantity) > 0)) throw new Error("INVALID_QUANTITY");

      const transactionDate =
        patch.transactionDate ?? String(existing.transactionDate);
      const nextCurrency = (
        patch.currency ?? String(existing.currency ?? "EUR")
      )
        .trim()
        .toUpperCase();
      const existingCurrency = String(existing.currency ?? "EUR")
        .trim()
        .toUpperCase();
      const existingDate = String(existing.transactionDate);
      const existingFx =
        existing.fxRate != null && Number(existing.fxRate) > 0
          ? Number(existing.fxRate)
          : 1;

      // Ledgers (multi-fiat cash + BTC wallet): form/API amountEur is portfolio base.
      // Equities: amountEur field is still native trade currency (legacy name).
      const isLedger = isLedgerLogbookAccountType(accountType ?? undefined);
      const existingNative =
        existing.amount != null && Number.isFinite(Number(existing.amount))
          ? Number(existing.amount)
          : Number(existing.amountEur);
      const existingBase = Number(existing.amountEur);
      const rawAmountPayload =
        patch.amountEur !== undefined
          ? patch.amountEur
          : isLedger
            ? existingBase
            : existingNative;
      if (!Number.isFinite(rawAmountPayload)) throw new Error("INVALID_AMOUNT");

      // Lock historical FX for trades unless override or date/currency change.
      // Multi-fiat cash always recomputes FX from qty ÷ base inside resolveLedgerWriteAmounts.
      let lockedFxRate: number | null;
      if (patch.fxRate != null && patch.fxRate > 0) {
        lockedFxRate = patch.fxRate;
      } else if (
        nextCurrency === existingCurrency &&
        transactionDate === existingDate
      ) {
        lockedFxRate = existingFx;
      } else {
        // Date or currency changed — allow historical re-lookup for the new date.
        lockedFxRate = null;
      }
      if (!symbol && !isFiatLedgerAccountType(accountType ?? undefined)) {
        throw new Error("INVALID_SYMBOL");
      }
      const fee =
        patch.fee !== undefined
          ? (patch.fee ?? 0)
          : existing.fee != null
            ? Number(existing.fee)
            : 0;
      const tax =
        patch.tax !== undefined
          ? (patch.tax ?? 0)
          : existing.tax != null
            ? Number(existing.tax)
            : 0;
      const baseAmounts = isLedger
        ? await resolveLedgerWriteAmounts(userId, {
            accountType,
            quantity,
            amountFromPayload: rawAmountPayload,
            currency: nextCurrency,
            transactionDate,
            fee,
            tax,
            fxRate: lockedFxRate,
          })
        : await resolveTradeWriteAmounts(userId, {
            accountType,
            transactionType: nextTransactionType,
            symbol,
            amountFromPayload: rawAmountPayload,
            currency: nextCurrency,
            transactionDate,
            fee,
            tax,
            fxRate: lockedFxRate,
          });
      if (isFiatLedgerAccountType(accountType ?? undefined)) {
        symbol = baseAmounts.currency;
      }
      if (!symbol) throw new Error("INVALID_SYMBOL");
      const amountEur = normalizeTransactionAmountEur(
        nextTransactionType,
        baseAmounts.amountBase,
      );

      if (nextTransactionType === "stock_split") {
        const notes = patch.notes !== undefined ? patch.notes : existing.notes;
        const split = validateStockSplitTransaction({
          quantity,
          notes,
          amountEur,
        });
        if (!split.ok) throw new Error(split.code);
      }

      const explicitPrice =
        patch.price !== undefined
          ? patch.price
          : existing.price != null
            ? Number(existing.price)
            : null;
      const price = deriveLogbookUnitPrice({
        quantity,
        amountBase: Math.abs(amountEur),
        explicitPrice: isLedgerLogbookAccountType(accountType ?? undefined)
          ? null
          : explicitPrice,
      });

      await db
        .update(transactions)
        .set({
          accountId: nextAccountId,
          symbol,
          name:
            patch.name !== undefined
              ? normalizeLogbookName(patch.name ?? "")
              : existing.name,
          transactionType: nextTransactionType,
          transactionDate,
          quantity: String(quantity),
          price: toDecimalString(price),
          amount: String(baseAmounts.amountNative),
          amountEur: String(amountEur),
          currency: baseAmounts.currency,
          fxRate: String(baseAmounts.fxRate),
          fee: toDecimalString(fee ?? 0),
          tax: toDecimalString(tax ?? 0),
          feeBase: toDecimalString(baseAmounts.feeBase),
          taxBase: toDecimalString(baseAmounts.taxBase),
          exchange:
            patch.exchange !== undefined
              ? patch.exchange?.trim() || null
              : existing.exchange,
          notes:
            patch.notes !== undefined
              ? patch.notes?.trim() || null
              : existing.notes,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(transactions.id, transactionId),
            eq(transactions.userId, userId),
          ),
        );

      await assertDesignatedPortemonnaieNonNegative(db, userId, [
        existing.accountId,
        nextAccountId,
      ]);

      if (symbol !== existing.symbol || patch.instrument) {
        const followed =
          symbol !== existing.symbol &&
          (await followInstrumentOnNicknameChange(
            db,
            userId,
            existing.symbol,
            symbol,
            patch.instrument,
          ));
        if (!followed) {
          await persistInstrumentForSymbol(
            db,
            userId,
            nextAccountId,
            symbol,
            patch.name !== undefined
              ? normalizeLogbookName(patch.name ?? "")
              : existing.name,
            patch.instrument,
          );
        }
      } else if (patch.name !== undefined) {
        const [instrumentRows, holdingRows] = await Promise.all([
          loadLinkedNameInstruments(db, userId),
          db
            .select({ symbol: holdings.symbol })
            .from(holdings)
            .where(eq(holdings.userId, userId)),
        ]);
        const linked = await syncLinkedNamesForSymbol(
          db,
          userId,
          symbol,
          patch.name,
          Promise.resolve(instrumentRows),
          Promise.resolve(holdingRows.map((row) => row.symbol)),
        );
        await rebuildPositionKeys(db, userId, [
          { accountId: existing.accountId, symbol: existing.symbol },
          { accountId: nextAccountId, symbol },
          ...linked.flatMap((linkedSymbol) => [
            { accountId: existing.accountId, symbol: linkedSymbol },
            { accountId: nextAccountId, symbol: linkedSymbol },
          ]),
        ]);
        return true;
      }

      await rebuildPositionKeys(db, userId, [
        { accountId: existing.accountId, symbol: existing.symbol },
        { accountId: nextAccountId, symbol },
      ]);

      return true;
    }),
  );

  if (!updated) return null;

  const row = await getLogbookRowById(actorId, transactionId, personFilter);
  if (row && rowOwnerId) {
    scheduleXbtLiveMarkRefresh(rowOwnerId, [row.symbol], "transaction_update");
  }
  if (row) {
    await recordOpsEvent({
      action: "logbook.update",
      userId: actorId,
      entityType: "transaction",
      entityId: transactionId,
      metadata: {
        accountId: row.accountId,
        symbol: row.symbol,
        transactionType: row.transactionType,
        dataUserId: rowOwnerId,
      },
    });
  }

  return row;
}

export async function deleteLogbookTransaction(
  actorUserId: string,
  transactionId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<boolean> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return false;
  const actorId = scope.actorUserId;
  let rowOwnerId: string | null = null;

  const deleted = await withDeadlockRetry(() =>
    withHouseholdLedgerWrite(scope, async (db) => {
      const [row] = await db
        .select({
          id: transactions.id,
          userId: transactions.userId,
          accountId: transactions.accountId,
          symbol: transactions.symbol,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.id, transactionId),
            ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          ),
        )
        .limit(1);

      if (!row) return null;
      if (
        !canWriteHouseholdLedgerRow({
          actorUserId: scope.actorUserId,
          actorRole: scope.role,
          rowUserId: row.userId,
          filter: scope.filter,
        })
      ) {
        throw new HouseholdWriteAccessError();
      }
      const userId = row.userId;
      rowOwnerId = userId;
      await assertNotPortemonnaieLogbookWrite(db, [row.accountId]);

      await db
        .delete(transactions)
        .where(
          and(
            eq(transactions.id, transactionId),
            eq(transactions.userId, userId),
          ),
        );
      await assertDesignatedPortemonnaieNonNegative(db, userId, [
        row.accountId,
      ]);
      await rebuildHoldingForSymbol(db, userId, row.accountId, row.symbol);
      await applyCachedPricesInDb(db, userId);

      return row;
    }),
  );

  if (!deleted) return false;

  await recordOpsEvent({
    action: "logbook.delete",
    userId: actorId,
    entityType: "transaction",
    entityId: transactionId,
    metadata: {
      accountId: deleted.accountId,
      symbol: deleted.symbol,
      dataUserId: rowOwnerId,
    },
  });

  return true;
}
