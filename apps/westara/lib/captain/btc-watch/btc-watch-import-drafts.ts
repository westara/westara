import "server-only";

import { and, eq, inArray, isNotNull } from "drizzle-orm";

import {
  type BtcWalletChain,
  btcWalletBookSymbol,
} from "@/lib/captain/accounts/btc-wallet-chain-shared";
import {
  type dedupeBtcLogbookDrafts,
  parseBtcWatchChainTxRef,
  planBtcWatchGrossLegHeal,
} from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import {
  historicalBtcRate,
  ledgerValuesFromDraft,
} from "@/lib/captain/btc-watch/btc-watch-rates";
import { activitySymbolsThatCanOpenHoldings } from "@/lib/captain/import/import-symbol-quota-shared";
import { withUserDb } from "@/lib/db";
import { transactions } from "@/lib/db/domain-schema";
import { assertSymbolQuotaForSymbols } from "@/lib/entitlements/symbol-quota";

/**
 * Collapse pre-netting per-leg rows (and mixed in+out for one txid) so the
 * next import writes at most one row per Bitcoin transaction.
 */
export async function healBtcWatchGrossLegs(input: {
  userId: string;
  accountId: string;
  base: string;
  chain: BtcWalletChain;
}): Promise<number> {
  const { userId, accountId, base, chain } = input;
  const bookSymbol = btcWalletBookSymbol(chain);
  return withUserDb(userId, async (db) => {
    const rows = await db
      .select({
        id: transactions.id,
        externalRef: transactions.externalRef,
        transactionType: transactions.transactionType,
        quantity: transactions.quantity,
        transactionDate: transactions.transactionDate,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, accountId),
          eq(transactions.symbol, bookSymbol),
          isNotNull(transactions.externalRef),
        ),
      );

    const plan = planBtcWatchGrossLegHeal(
      rows.map((row) => ({
        id: row.id,
        externalRef: row.externalRef,
        transactionType: String(row.transactionType),
        quantity: row.quantity,
        transactionDate: String(row.transactionDate),
      })),
      chain,
    );
    if (plan.length === 0) return 0;

    const deleteIds = plan.flatMap((item) => item.deleteIds);
    if (deleteIds.length > 0) {
      await db
        .delete(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, accountId),
            inArray(transactions.id, deleteIds),
          ),
        );
    }

    let healed = 0;
    for (const item of plan) {
      if (!item.insert) continue;
      const qty = Number(item.insert.quantity);
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const btcEur = await historicalBtcRate(
        base,
        item.insert.transactionDate,
        chain,
      );
      await db.insert(transactions).values(
        ledgerValuesFromDraft({
          userId,
          accountId,
          base,
          draft: item.insert,
          btcEur,
        }),
      );
      healed++;
    }
    return healed;
  });
}

export async function importDrafts(input: {
  userId: string;
  accountId: string;
  base: string;
  chain: BtcWalletChain;
  drafts: ReturnType<typeof dedupeBtcLogbookDrafts>;
}): Promise<{ imported: number; skipped: number }> {
  const { userId, accountId, base, chain, drafts } = input;
  let imported = 0;
  let skipped = 0;

  await assertSymbolQuotaForSymbols(
    userId,
    activitySymbolsThatCanOpenHoldings(
      drafts.map((draft) => ({
        symbol: draft.symbol,
        transactionType: draft.transactionType,
        quantity: Number(draft.quantity),
      })),
    ),
  );

  await withUserDb(userId, async (db) => {
    const existingRows = await db
      .select({
        id: transactions.id,
        ref: transactions.externalRef,
        quantity: transactions.quantity,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, accountId),
          isNotNull(transactions.externalRef),
        ),
      );

    const existingByRef = new Map<string, { id: string; quantity: string }>();
    const existingTxids = new Set<string>();
    for (const row of existingRows) {
      if (!row.ref) continue;
      existingByRef.set(row.ref, {
        id: row.id,
        quantity: String(row.quantity),
      });
      const parsed = parseBtcWatchChainTxRef(row.ref);
      if (parsed) existingTxids.add(parsed.txid);
    }

    for (const draft of drafts) {
      const qty = Number(draft.quantity);
      if (!Number.isFinite(qty) || qty <= 0) continue;

      const existing = existingByRef.get(draft.externalRef);
      if (existing) {
        if (existing.quantity === draft.quantity) {
          skipped++;
          continue;
        }
        const btcEur = await historicalBtcRate(
          base,
          draft.transactionDate,
          chain,
        );
        const values = ledgerValuesFromDraft({
          userId,
          accountId,
          base,
          draft,
          btcEur,
        });
        await db
          .update(transactions)
          .set({
            transactionType: values.transactionType,
            quantity: values.quantity,
            price: values.price,
            amount: values.amount,
            amountEur: values.amountEur,
            notes: values.notes,
            transactionDate: values.transactionDate,
          })
          .where(
            and(
              eq(transactions.id, existing.id),
              eq(transactions.userId, userId),
            ),
          );
        existingByRef.set(draft.externalRef, {
          id: existing.id,
          quantity: draft.quantity,
        });
        imported++;
        continue;
      }

      if (existingTxids.has(draft.txid)) {
        skipped++;
        continue;
      }

      const btcEur = await historicalBtcRate(
        base,
        draft.transactionDate,
        chain,
      );
      try {
        await db.insert(transactions).values(
          ledgerValuesFromDraft({
            userId,
            accountId,
            base,
            draft,
            btcEur,
          }),
        );
        existingByRef.set(draft.externalRef, {
          id: draft.externalRef,
          quantity: draft.quantity,
        });
        existingTxids.add(draft.txid);
        imported++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (/unique|duplicate/i.test(msg)) {
          skipped++;
        } else {
          throw err;
        }
      }
    }
  });

  return { imported, skipped };
}
