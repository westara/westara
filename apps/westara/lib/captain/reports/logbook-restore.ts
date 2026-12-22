import "server-only";

import { eq } from "drizzle-orm";

import { createAccountSettings } from "@/lib/captain/accounts";
import { recordOpsEvent } from "@/lib/captain/audit/ops-audit";
import type { TransactionType } from "@/lib/captain/core/types";
import { rebuildHoldingForSymbol } from "@/lib/captain/fleet/holdings-projection";
import { getHistoricalFxRate } from "@/lib/captain/fx/fx-service";
import {
  DEFAULT_PORTFOLIO_BASE,
  isFxRateMissingError,
} from "@/lib/captain/fx/fx-shared";
import { activitySymbolsThatCanOpenHoldings } from "@/lib/captain/import/import-symbol-quota-shared";
import { applyCachedPricesInDb } from "@/lib/captain/pricing/price-service";
import type { LogbookCsvExportRow } from "@/lib/captain/reports/logbook-export-shared";
import {
  assertLogbookRestoreWithinLimits,
  buildLogbookRestoreSoftKey,
  type LogbookRestorePlan,
  normalizeRestoreAccountType,
  parseLogbookRestoreSource,
  planLogbookRestore,
} from "@/lib/captain/reports/logbook-restore-shared";
import { normalizeTransactionAmountEur } from "@/lib/captain/reports/transaction-amount-shared";
import { resolveTransactionBaseAmounts } from "@/lib/captain/reports/transaction-fx-shared";
import {
  normalizeTransactionQuantity,
  openingBalanceKeepsSign,
} from "@/lib/captain/reports/transaction-quantity-shared";
import { accounts, transactions } from "@/lib/db/domain-schema";
import { assertSymbolQuotaForSymbols } from "@/lib/entitlements/symbol-quota";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

const RESTORE_TX_TYPES = new Set<string>([
  "buy",
  "sell",
  "dividend",
  "transfer_in",
  "transfer_out",
  "stock_split",
  "fee",
  "opening_balance",
]);

function toDecimal(value: number | null | undefined): string | null {
  if (value == null || !Number.isFinite(value)) return null;
  return String(value);
}

function toRequiredDecimal(value: number): string {
  return String(value);
}

function isPostgresUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: string }).code;
  if (code === "23505") return true;
  const cause = (error as { cause?: unknown }).cause;
  if (cause && typeof cause === "object") {
    return (cause as { code?: string }).code === "23505";
  }
  return false;
}

export type LogbookRestoreResult = {
  dryRun: boolean;
  plan: LogbookRestorePlan;
  accountsCreated: number;
  transactionsImported: number;
  transactionsSkipped: number;
};

export async function planLogbookRestoreForUser(
  actorUserId: string,
  payload: unknown,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<LogbookRestorePlan> {
  const source = parseLogbookRestoreSource(payload);
  if (!source) {
    throw new Error("INVALID_RESTORE_PAYLOAD");
  }

  const txCount =
    source.kind === "logbook_export"
      ? source.document.transactions.length
      : source.transactions.length;
  assertLogbookRestoreWithinLimits(txCount);

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  return withHouseholdLedgerDb(scope, async (db) => {
    const accountRows = await db
      .select({
        id: accounts.id,
        name: accounts.name,
      })
      .from(accounts)
      .where(eq(accounts.userId, userId));

    const nameById = new Map(accountRows.map((row) => [row.id, row.name]));
    const txRows = await db
      .select({
        accountId: transactions.accountId,
        symbol: transactions.symbol,
        transactionType: transactions.transactionType,
        transactionDate: transactions.transactionDate,
        quantity: transactions.quantity,
        price: transactions.price,
        externalRef: transactions.externalRef,
      })
      .from(transactions)
      .where(eq(transactions.userId, userId));

    const existingSoftKeys = new Set<string>();
    for (const row of txRows) {
      existingSoftKeys.add(
        buildLogbookRestoreSoftKey({
          transactionDate: String(row.transactionDate),
          accountName: nameById.get(row.accountId) ?? "",
          symbol: row.symbol,
          transactionType: String(row.transactionType),
          quantity: Number(row.quantity),
          price: row.price != null ? Number(row.price) : null,
          externalRef: row.externalRef,
        }),
      );
    }

    return planLogbookRestore({
      source,
      existingAccountNames: accountRows.map((row) => row.name),
      existingSoftKeys,
    });
  });
}

export async function restoreLogbookFromPayload(
  actorUserId: string,
  payload: unknown,
  options?: { dryRun?: boolean },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<LogbookRestoreResult> {
  const dryRun = options?.dryRun !== false;
  const plan = await planLogbookRestoreForUser(
    actorUserId,
    payload,
    personFilter,
  );

  if (dryRun) {
    return {
      dryRun: true,
      plan,
      accountsCreated: 0,
      transactionsImported: 0,
      transactionsSkipped: plan.skipDuplicate + plan.skipInvalid,
    };
  }

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const actorId = scope.actorUserId;
  await assertSymbolQuotaForSymbols(
    actorUserId,
    activitySymbolsThatCanOpenHoldings(
      plan.transactions.filter(isRestorableTx).map((tx) => ({
        symbol: tx.symbol,
        transactionType: tx.transactionType,
        quantity: tx.quantity,
        accountKey: tx.accountName,
      })),
    ),
  );
  let accountsCreated = 0;
  let transactionsImported = 0;
  let transactionsSkipped = 0;
  let skippedFxMissing = 0;
  const touched = new Set<string>();

  // Ensure missing accounts exist (prefer type/currency from full export seeds).
  for (const seed of plan.missingAccountSeeds) {
    try {
      await createAccountSettings(userId, {
        name: seed.name,
        accountType: normalizeRestoreAccountType(seed.accountType),
        nativeCurrency:
          seed.nativeCurrency?.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE,
      });
      accountsCreated += 1;
    } catch (error) {
      // Concurrent create / name collision — continue as existing.
      if (isPostgresUniqueViolation(error)) continue;
      if (error instanceof Error && error.message === "INVALID_NAME") continue;
      throw error;
    }
  }

  await withHouseholdLedgerWrite(scope, async (db) => {
    const accountRows = await db
      .select({
        id: accounts.id,
        name: accounts.name,
      })
      .from(accounts)
      .where(eq(accounts.userId, userId));

    const accountIdByName = new Map(
      accountRows.map((row) => [row.name.trim().toLowerCase(), row.id]),
    );

    const existingSoftKeys = new Set<string>();
    const existing = await db
      .select({
        accountId: transactions.accountId,
        symbol: transactions.symbol,
        transactionType: transactions.transactionType,
        transactionDate: transactions.transactionDate,
        quantity: transactions.quantity,
        price: transactions.price,
        externalRef: transactions.externalRef,
      })
      .from(transactions)
      .where(eq(transactions.userId, userId));

    const nameById = new Map(accountRows.map((row) => [row.id, row.name]));
    for (const row of existing) {
      existingSoftKeys.add(
        buildLogbookRestoreSoftKey({
          transactionDate: String(row.transactionDate),
          accountName: nameById.get(row.accountId) ?? "",
          symbol: row.symbol,
          transactionType: String(row.transactionType),
          quantity: Number(row.quantity),
          price: row.price != null ? Number(row.price) : null,
          externalRef: row.externalRef,
        }),
      );
    }

    for (const tx of plan.transactions) {
      if (!isRestorableTx(tx)) {
        transactionsSkipped += 1;
        continue;
      }
      const softKey = buildLogbookRestoreSoftKey(tx);
      if (existingSoftKeys.has(softKey)) {
        transactionsSkipped += 1;
        continue;
      }

      const accountId = accountIdByName.get(
        tx.accountName.trim().toLowerCase(),
      );
      if (!accountId) {
        transactionsSkipped += 1;
        continue;
      }

      const type = tx.transactionType as TransactionType;
      const quantity = normalizeTransactionQuantity(type, tx.quantity, {
        keepOpeningSign: openingBalanceKeepsSign({ symbol: tx.symbol }),
      });
      let fxRate = tx.fxRate > 0 ? tx.fxRate : 1;
      let amountNative = Math.abs(tx.amount);
      let amountEur = normalizeTransactionAmountEur(
        type,
        Math.abs(tx.amountEur),
      );

      if (
        tx.currency.toUpperCase() !== DEFAULT_PORTFOLIO_BASE &&
        (fxRate === 1 || !Number.isFinite(fxRate))
      ) {
        let resolved: Awaited<ReturnType<typeof resolveTransactionBaseAmounts>>;
        try {
          resolved = await resolveTransactionBaseAmounts({
            currency: tx.currency,
            transactionDate: tx.transactionDate,
            amountNative,
            fee: tx.fee ?? 0,
            tax: tx.tax ?? 0,
            getHistoricalFxRate,
          });
        } catch (err) {
          if (!isFxRateMissingError(err)) throw err;
          skippedFxMissing += 1;
          transactionsSkipped += 1;
          continue;
        }
        fxRate = resolved.fxRate;
        amountEur = normalizeTransactionAmountEur(type, resolved.amountBase);
        amountNative = Math.abs(resolved.amountNative);
      }

      try {
        await db.insert(transactions).values({
          userId,
          accountId,
          symbol: tx.symbol.trim().toUpperCase(),
          name: tx.name?.trim() || null,
          transactionType: type,
          quantity: toRequiredDecimal(quantity),
          price: toDecimal(tx.price),
          amount: toRequiredDecimal(amountNative),
          fee: toDecimal(tx.fee ?? 0) ?? "0",
          tax: toDecimal(tx.tax ?? 0) ?? "0",
          currency: tx.currency.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE,
          fxRate: toDecimal(fxRate) ?? "1",
          amountEur: toRequiredDecimal(amountEur),
          feeBase: toDecimal((tx.fee ?? 0) * fxRate),
          taxBase: toDecimal((tx.tax ?? 0) * fxRate),
          transactionDate: tx.transactionDate,
          exchange: tx.exchange?.trim() || null,
          notes: tx.notes?.trim() || null,
          externalRef: tx.externalRef?.trim() || null,
        });
      } catch (error) {
        if (isPostgresUniqueViolation(error)) {
          transactionsSkipped += 1;
          existingSoftKeys.add(softKey);
          continue;
        }
        throw error;
      }

      existingSoftKeys.add(softKey);
      transactionsImported += 1;
      touched.add(`${accountId}:${tx.symbol.trim().toUpperCase()}`);
    }

    for (const key of touched) {
      const sep = key.indexOf(":");
      const accountId = key.slice(0, sep);
      const symbol = key.slice(sep + 1);
      await rebuildHoldingForSymbol(db, userId, accountId, symbol);
    }
    if (touched.size > 0) {
      await applyCachedPricesInDb(db, userId);
    }
  });

  if (skippedFxMissing > 0) {
    logger.warn("logbook_restore.fx_missing", { skippedFxMissing });
  }

  await recordOpsEvent({
    action: "logbook.restore",
    userId: actorId,
    entityType: "logbook",
    entityId: userId,
    metadata: {
      accountsCreated,
      transactionsImported,
      transactionsSkipped,
      source: plan.source,
      dataUserId: userId,
    },
  });

  return {
    dryRun: false,
    plan,
    accountsCreated,
    transactionsImported,
    transactionsSkipped,
  };
}

function isRestorableTx(tx: LogbookCsvExportRow): boolean {
  if (!tx.symbol?.trim() || !tx.transactionDate) return false;
  if (!(Math.abs(tx.quantity) > 0)) return false;
  if (!RESTORE_TX_TYPES.has(tx.transactionType)) return false;
  return true;
}
