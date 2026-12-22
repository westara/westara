import "server-only";

import { and, desc, eq, lte } from "drizzle-orm";

import type { BtcWalletChain } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import type { BtcWatchLogbookDraft } from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import { getHistoricalFxRate } from "@/lib/captain/fx/fx-service";
import { isFxRateMissingError } from "@/lib/captain/fx/fx-shared";
import { normalizeTransactionAmountEur } from "@/lib/captain/reports/transaction-amount-shared";
import { withServiceDb } from "@/lib/db";
import { priceHistory } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

export async function historicalBtcRate(
  base: string,
  asOf: string,
  chain: BtcWalletChain = "bitcoin",
): Promise<number> {
  if (chain === "xbt") return historicalXbtEur(base, asOf);
  try {
    return await getHistoricalFxRate("BTC", base, asOf);
  } catch {
    try {
      const today = new Date().toISOString().slice(0, 10);
      return await getHistoricalFxRate("BTC", base, today);
    } catch (err) {
      // Sats must still be booked so the ledger matches the chain balance.
      logger.warn("btc_watch.fx_missing", {
        base,
        asOf,
        fxMissing: isFxRateMissingError(err),
      });
      return 1;
    }
  }
}

/** EUR close of the xbt.live reference on or before `asOf`, in the book currency. 0 when missing. */
async function historicalXbtEur(base: string, asOf: string): Promise<number> {
  const row = await withServiceDb(async (db) => {
    const [hit] = await db
      .select({ close: priceHistory.close })
      .from(priceHistory)
      .where(
        and(
          eq(priceHistory.symbol, "BTCB2"),
          eq(priceHistory.assetClass, "bitcoin"),
          lte(priceHistory.priceDate, asOf),
        ),
      )
      .orderBy(desc(priceHistory.priceDate))
      .limit(1);
    return hit ?? null;
  });
  const eur = row ? Number(row.close) : 0;
  if (!Number.isFinite(eur) || eur <= 0) return 0;
  if (base === "EUR") return eur;
  try {
    const fx = await getHistoricalFxRate("EUR", base, asOf);
    return fx > 0 ? eur * fx : 0;
  } catch {
    return 0;
  }
}

export function ledgerValuesFromDraft(input: {
  userId: string;
  accountId: string;
  base: string;
  draft: BtcWatchLogbookDraft;
  btcEur: number;
}) {
  const qty = Number(input.draft.quantity);
  const priced = input.btcEur > 0;
  const fiatAbs = priced ? Math.abs(qty) * input.btcEur : 0;
  const amountEur = normalizeTransactionAmountEur(
    input.draft.transactionType,
    fiatAbs,
  );
  return {
    userId: input.userId,
    accountId: input.accountId,
    symbol: input.draft.symbol,
    name: null,
    transactionType: input.draft.transactionType,
    quantity: input.draft.quantity,
    price: priced && qty > 0 ? String(fiatAbs / qty) : null,
    amount: String(Math.abs(amountEur)),
    amountEur: String(amountEur),
    fee: "0",
    tax: "0",
    currency: input.base,
    fxRate: "1",
    feeBase: "0",
    taxBase: "0",
    transactionDate: input.draft.transactionDate,
    exchange: null,
    notes: input.draft.notes,
    externalRef: input.draft.externalRef,
  };
}
