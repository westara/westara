import "server-only";

import { and, eq } from "drizzle-orm";

import {
  XBT_FORK_BOOK_SYMBOL,
  xbtHoldingMarkNeedsRefresh,
} from "@/lib/captain/pricing/xbt-live-shared";
import { type CaptainDb, withUserDb } from "@/lib/db";
import { holdings } from "@/lib/db/domain-schema";

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

async function actorXbtHoldingsNeedMarkRefresh(
  db: CaptainDb,
  userId: string,
): Promise<boolean> {
  const rows = await db
    .select({
      symbol: holdings.symbol,
      lastPrice: holdings.lastPrice,
      priceUpdatedAt: holdings.priceUpdatedAt,
    })
    .from(holdings)
    .where(
      and(eq(holdings.userId, userId), eq(holdings.assetClass, "bitcoin")),
    );
  return rows.some((row) =>
    xbtHoldingMarkNeedsRefresh({
      symbol: row.symbol,
      lastPrice: num(row.lastPrice),
      priceUpdatedAt: row.priceUpdatedAt,
    }),
  );
}

/**
 * Best-effort xbt.live refresh for the actor's own XBT* rows when the mark
 * is missing or older than the attention window. The fetch stays outside
 * the fleet read transaction. Never opens another member's tenant.
 */
export async function refreshActorXbtMarkIfNeeded(
  userId: string,
): Promise<void> {
  const needs = await withUserDb(userId, (db) =>
    actorXbtHoldingsNeedMarkRefresh(db, userId),
  );
  if (!needs) return;
  const { refreshXbtLiveMarkBestEffort } = await import(
    "@/lib/captain/reports/logbook-transactions-write"
  );
  await refreshXbtLiveMarkBestEffort(
    userId,
    [XBT_FORK_BOOK_SYMBOL],
    "fleet_read",
  );
}
