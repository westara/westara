/**
 * Server: re-align holdings.currency from logbook lots + price listing.
 * Called on price apply so dual-listed EUR books drop sticky USD without a
 * full Fleet rebuild.
 *
 * Gated with `shouldCheckHoldingCurrencyHeal` so healthy same-currency books
 * skip the logbook scan on every refresh.
 */
import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import {
  resolveHoldingCurrency,
  shouldCheckHoldingCurrencyHeal,
} from "@/lib/captain/fleet/holdings-currency-shared";
import { normalizeLedgerEventDate } from "@/lib/captain/ledger/stock-split-shared";
import type { CaptainDb } from "@/lib/db";
import {
  accounts,
  holdings,
  transactions,
  userInstruments,
} from "@/lib/db/domain-schema";

export async function healHoldingBookCurrenciesInDb(
  db: CaptainDb,
  userId: string,
): Promise<number> {
  const holdingRows = await db
    .select({
      id: holdings.id,
      accountId: holdings.accountId,
      symbol: holdings.symbol,
      assetClass: holdings.assetClass,
      currency: holdings.currency,
    })
    .from(holdings)
    .where(eq(holdings.userId, userId));

  if (!holdingRows.length) return 0;

  const symbols = [...new Set(holdingRows.map((r) => r.symbol))];
  const accountIds = [...new Set(holdingRows.map((r) => r.accountId))];

  const [instruments, accountRows] = await Promise.all([
    db
      .select({
        symbol: userInstruments.symbol,
        pricingTicker: userInstruments.pricingTicker,
        assetClass: userInstruments.assetClass,
      })
      .from(userInstruments)
      .where(
        and(
          eq(userInstruments.userId, userId),
          inArray(userInstruments.symbol, symbols),
        ),
      ),
    db
      .select({
        id: accounts.id,
        nativeCurrency: accounts.nativeCurrency,
      })
      .from(accounts)
      .where(
        and(eq(accounts.userId, userId), inArray(accounts.id, accountIds)),
      ),
  ]);

  const instrumentBySymbol = new Map(
    instruments.map((r) => [r.symbol, r] as const),
  );
  const accountNativeById = new Map(
    accountRows.map((r) => [r.id, String(r.nativeCurrency ?? "EUR")] as const),
  );

  const candidates = holdingRows.filter((row) => {
    const instrument = instrumentBySymbol.get(row.symbol);
    return shouldCheckHoldingCurrencyHeal({
      currency: row.currency,
      assetClass: String(
        instrument?.assetClass ?? row.assetClass ?? "us_equity",
      ),
      pricingTicker: instrument?.pricingTicker ?? null,
      accountNativeCurrency: accountNativeById.get(row.accountId) ?? "EUR",
    });
  });

  if (!candidates.length) return 0;

  const candidateSymbols = [...new Set(candidates.map((r) => r.symbol))];

  const txRows = await db
    .select({
      accountId: transactions.accountId,
      symbol: transactions.symbol,
      transactionType: transactions.transactionType,
      quantity: transactions.quantity,
      currency: transactions.currency,
      transactionDate: transactions.transactionDate,
      createdAt: transactions.createdAt,
      notes: transactions.notes,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        inArray(transactions.symbol, candidateSymbols),
      ),
    );

  const txsByKey = new Map<string, typeof txRows>();
  for (const row of txRows) {
    const key = `${row.accountId}:${row.symbol}`;
    const list = txsByKey.get(key);
    if (list) list.push(row);
    else txsByKey.set(key, [row]);
  }

  let healed = 0;
  for (const row of candidates) {
    const instrument = instrumentBySymbol.get(row.symbol);
    const events = (txsByKey.get(`${row.accountId}:${row.symbol}`) ?? []).map(
      (tx) => ({
        transactionType: tx.transactionType,
        quantity: Number(tx.quantity) || 0,
        currency: tx.currency,
        transactionDate: normalizeLedgerEventDate(tx.transactionDate),
        createdAt: tx.createdAt,
        notes: tx.notes,
      }),
    );

    const assetClass = String(
      instrument?.assetClass ?? row.assetClass ?? "us_equity",
    );
    const next = resolveHoldingCurrency({
      events,
      pricingTicker: instrument?.pricingTicker ?? null,
      assetClass,
      existingCurrency: row.currency,
      accountNativeCurrency: accountNativeById.get(row.accountId) ?? "EUR",
    });

    const current = String(row.currency ?? "")
      .trim()
      .toUpperCase();
    if (current === next) continue;

    await db
      .update(holdings)
      .set({
        currency: next,
        // Clear both marks so applyPrices re-stamps in the new unit (not a
        // leftover base mark misread as native when cache misses).
        lastPriceNative: null,
        lastPrice: null,
        updatedAt: new Date(),
      })
      .where(and(eq(holdings.id, row.id), eq(holdings.userId, userId)));
    healed += 1;
  }

  return healed;
}
