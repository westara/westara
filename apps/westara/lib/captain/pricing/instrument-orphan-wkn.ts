/**
 * Execute orphan WKN instrument cleanup after Symbol remap (import / Fleet heal).
 */
import "server-only";

import { and, eq } from "drizzle-orm";

import type { AssetClass } from "@/lib/captain/core/types";
import {
  type OrphanInstrumentRef,
  planOrphanWknInstrumentCleanup,
} from "@/lib/captain/pricing/instrument-orphan-wkn-shared";
import { upsertUserInstrumentInDb } from "@/lib/captain/pricing/instruments";
import {
  holdings,
  transactions,
  userInstruments,
} from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";

async function loadLiveSymbols(
  db: CaptainDb,
  userId: string,
): Promise<Set<string>> {
  const [txRows, holdingRows] = await Promise.all([
    db
      .selectDistinct({ symbol: transactions.symbol })
      .from(transactions)
      .where(eq(transactions.userId, userId)),
    db
      .selectDistinct({ symbol: holdings.symbol })
      .from(holdings)
      .where(eq(holdings.userId, userId)),
  ]);
  const live = new Set<string>();
  for (const row of txRows) {
    const s = row.symbol?.trim().toUpperCase();
    if (s) live.add(s);
  }
  for (const row of holdingRows) {
    const s = row.symbol?.trim().toUpperCase();
    if (s) live.add(s);
  }
  return live;
}

async function loadInstrumentRefs(
  db: CaptainDb,
  userId: string,
): Promise<OrphanInstrumentRef[]> {
  const rows = await db
    .select({
      symbol: userInstruments.symbol,
      name: userInstruments.name,
      wkn: userInstruments.wkn,
      isin: userInstruments.isin,
      pricingTicker: userInstruments.pricingTicker,
      assetClass: userInstruments.assetClass,
      coingeckoId: userInstruments.coingeckoId,
    })
    .from(userInstruments)
    .where(eq(userInstruments.userId, userId));

  return rows.map((row) => ({
    symbol: row.symbol,
    name: row.name,
    wkn: row.wkn,
    isin: row.isin,
    pricingTicker: row.pricingTicker,
    assetClass: row.assetClass,
    coingeckoId: row.coingeckoId,
  }));
}

/**
 * Remove or rename WKN-shaped instruments that no longer appear in
 * transactions/holdings, merging ISIN/WKN/listing into the captain ticker.
 * Safe / idempotent. Returns number of orphan instruments cleaned up.
 */
export async function cleanupOrphanWknInstrumentsWithDb(
  db: CaptainDb,
  userId: string,
): Promise<number> {
  const [instruments, liveSymbols] = await Promise.all([
    loadInstrumentRefs(db, userId),
    loadLiveSymbols(db, userId),
  ]);

  const actions = planOrphanWknInstrumentCleanup({
    instruments,
    liveSymbols,
  });
  if (actions.length === 0) return 0;

  let cleaned = 0;

  for (const action of actions) {
    // Re-check live set mid-loop is unnecessary for single-user tx; actions
    // were planned from a consistent snapshot.
    if (action.kind === "rename") {
      // If target appeared meanwhile, fall through would conflict — skip rename
      // when target row already exists.
      const [targetExists] = await db
        .select({ symbol: userInstruments.symbol })
        .from(userInstruments)
        .where(
          and(
            eq(userInstruments.userId, userId),
            eq(userInstruments.symbol, action.toSymbol),
          ),
        )
        .limit(1);
      if (targetExists) {
        // Target appeared — treat as merge_delete of from into to.
        const orphan = instruments.find(
          (i) => i.symbol.toUpperCase() === action.fromSymbol,
        );
        const target = instruments.find(
          (i) => i.symbol.toUpperCase() === action.toSymbol,
        );
        if (!orphan || !target) continue;
        const replan = planOrphanWknInstrumentCleanup({
          instruments: [orphan, target],
          liveSymbols,
        });
        const merge = replan.find(
          (a) =>
            a.kind === "merge_delete" && a.orphanSymbol === action.fromSymbol,
        );
        if (merge?.kind !== "merge_delete") continue;
        await applyMergeDelete(db, userId, merge);
        cleaned += 1;
        continue;
      }

      await db
        .update(userInstruments)
        .set({
          symbol: action.toSymbol,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(userInstruments.userId, userId),
            eq(userInstruments.symbol, action.fromSymbol),
          ),
        );
      cleaned += 1;
      continue;
    }

    await applyMergeDelete(db, userId, action);
    cleaned += 1;
  }

  return cleaned;
}

async function applyMergeDelete(
  db: CaptainDb,
  userId: string,
  action: Extract<
    ReturnType<typeof planOrphanWknInstrumentCleanup>[number],
    { kind: "merge_delete" }
  >,
): Promise<void> {
  const patch = action.patchTarget;
  const assetClass = (patch.assetClass ?? "other") as AssetClass;

  if (patch.pricingTicker.trim()) {
    await upsertUserInstrumentInDb(db, userId, {
      symbol: action.targetSymbol,
      name: patch.name,
      assetClass,
      pricingTicker: patch.pricingTicker,
      isin: patch.isin,
      wkn: patch.wkn,
      coingeckoId: patch.coingeckoId,
    });
  }

  await db
    .delete(userInstruments)
    .where(
      and(
        eq(userInstruments.userId, userId),
        eq(userInstruments.symbol, action.orphanSymbol),
      ),
    );
}
