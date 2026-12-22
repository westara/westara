import "server-only";

import { and, eq, sql } from "drizzle-orm";

import {
  isBtcWalletAccountType,
  isFiatLedgerAccountType,
  isLedgerLogbookAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import type { TransactionType } from "@/lib/captain/core/types";
import { rebuildHoldingForSymbol } from "@/lib/captain/fleet/holdings-projection";
import { getHistoricalFxRate } from "@/lib/captain/fx/fx-service";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-identity-shared";
import { validateInstrumentSetup } from "@/lib/captain/pricing/instrument-setup-shared";
import { upsertUserInstrumentInDb } from "@/lib/captain/pricing/instruments";
import { applyCachedPricesInDb } from "@/lib/captain/pricing/price-service";
import { getCaptainProfile } from "@/lib/captain/profile";
import { isBtcExchangeOpeningBalanceForm } from "@/lib/captain/reports/logbook-btc-opening-shared";
import {
  normalizeLogbookName,
  normalizeLogbookSymbol,
} from "@/lib/captain/reports/logbook-form-shared";
import {
  listingLooksLikeSilentNicknameDefault,
  pickVerifiedSiblingInstrumentToFollow,
  planFollowInstrumentOnNicknameChange,
} from "@/lib/captain/reports/logbook-instrument-attach-shared";
import { resolveLinkedSymbolsForNameSync } from "@/lib/captain/reports/logbook-name-sync-shared";
import type { LogbookInstrumentInput } from "@/lib/captain/reports/logbook-transactions-types";
import {
  resolveBtcExchangeOpeningBaseAmounts,
  resolveTransactionBaseAmounts,
  type TransactionBaseAmounts,
} from "@/lib/captain/reports/transaction-fx-shared";
import {
  accounts,
  holdings,
  transactions,
  userInstruments,
} from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";

export type PositionKey = { accountId: string; symbol: string };

function positionKey(accountId: string, symbol: string): string {
  return `${accountId}:${symbol}`;
}

function uniquePositionKeys(keys: PositionKey[]): PositionKey[] {
  const seen = new Set<string>();
  return keys.filter((key) => {
    const id = positionKey(key.accountId, key.symbol);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export async function rebuildPositionKeys(
  db: CaptainDb,
  userId: string,
  keys: PositionKey[],
): Promise<void> {
  const unique = uniquePositionKeys(keys);
  for (const key of unique) {
    await rebuildHoldingForSymbol(db, userId, key.accountId, key.symbol);
  }
  if (unique.length > 0) {
    await applyCachedPricesInDb(db, userId);
  }
}

async function userInstrumentExists(
  db: CaptainDb,
  userId: string,
  symbol: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: userInstruments.id })
    .from(userInstruments)
    .where(
      and(
        eq(userInstruments.userId, userId),
        eq(userInstruments.symbol, symbol),
      ),
    )
    .limit(1);
  return row != null;
}

export async function loadLinkedNameInstruments(
  db: CaptainDb,
  userId: string,
): Promise<
  Array<{
    symbol: string;
    wkn: string | null;
    pricingTicker: string;
  }>
> {
  return db
    .select({
      symbol: userInstruments.symbol,
      wkn: userInstruments.wkn,
      pricingTicker: userInstruments.pricingTicker,
    })
    .from(userInstruments)
    .where(eq(userInstruments.userId, userId));
}

export async function syncLinkedNamesForSymbol(
  db: CaptainDb,
  userId: string,
  symbol: string,
  name: string | null | undefined,
  instruments = loadLinkedNameInstruments(db, userId),
  holdingSymbols = db
    .select({ symbol: holdings.symbol })
    .from(holdings)
    .where(eq(holdings.userId, userId))
    .then((rows) => rows.map((row) => row.symbol)),
): Promise<string[]> {
  const root = normalizeLogbookSymbol(symbol);
  if (!root || isLogbookCashSymbol(root)) return [];

  const normalized = normalizeLogbookName(name ?? "");
  const linked = resolveLinkedSymbolsForNameSync(
    root,
    await instruments,
    await holdingSymbols,
  );

  for (const linkedSymbol of linked) {
    if (await userInstrumentExists(db, userId, linkedSymbol)) {
      await db
        .update(userInstruments)
        .set({
          name: normalized,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(userInstruments.userId, userId),
            eq(userInstruments.symbol, linkedSymbol),
          ),
        );
    }

    await db
      .update(holdings)
      .set({
        name: normalized,
        updatedAt: new Date(),
      })
      .where(
        and(eq(holdings.userId, userId), eq(holdings.symbol, linkedSymbol)),
      );
  }

  return linked;
}

export async function loadAccountType(
  db: CaptainDb,
  userId: string,
  accountId: string,
): Promise<string | null> {
  const booking = await loadAccountBooking(db, userId, accountId);
  return booking.accountType;
}

export async function loadAccountBooking(
  db: CaptainDb,
  userId: string,
  accountId: string,
): Promise<{ accountType: string | null; network: string | null }> {
  const [row] = await db
    .select({
      accountType: accounts.accountType,
      network: accounts.network,
    })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
    .limit(1);
  return {
    accountType: row?.accountType ?? null,
    network: row?.network ?? null,
  };
}

/**
 * Nickname remap: keep the live Price listing on the existing instrument.
 * Rename when this was the last trade on the old book ticker; clone (including
 * quoteVerifiedAt) when siblings remain. Returns true when persist is skipped.
 */
export async function followInstrumentOnNicknameChange(
  db: CaptainDb,
  userId: string,
  oldSymbol: string,
  newSymbol: string,
  payload?: LogbookInstrumentInput,
): Promise<boolean> {
  const from = normalizeLogbookSymbol(oldSymbol);
  const to = normalizeLogbookSymbol(newSymbol);
  if (!from || !to || from === to) return false;

  const [oldInstrument, newExists, remainingRows] = await Promise.all([
    db
      .select({
        id: userInstruments.id,
        name: userInstruments.name,
        assetClass: userInstruments.assetClass,
        pricingTicker: userInstruments.pricingTicker,
        isin: userInstruments.isin,
        wkn: userInstruments.wkn,
        coingeckoId: userInstruments.coingeckoId,
        quoteVerifiedAt: userInstruments.quoteVerifiedAt,
      })
      .from(userInstruments)
      .where(
        and(
          eq(userInstruments.userId, userId),
          eq(userInstruments.symbol, from),
        ),
      )
      .limit(1)
      .then((rows) => rows[0] ?? null),
    userInstrumentExists(db, userId, to),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(transactions)
      .where(
        and(eq(transactions.userId, userId), eq(transactions.symbol, from)),
      )
      .then((rows) => Number(rows[0]?.count ?? 0)),
  ]);

  const plan = planFollowInstrumentOnNicknameChange({
    oldSymbol: from,
    newSymbol: to,
    oldPricingTicker: oldInstrument?.pricingTicker ?? null,
    payloadPricingTicker: payload?.pricingTicker,
    newSymbolHasInstrument: newExists,
    remainingTradesOnOldSymbol: remainingRows,
  });
  if (plan === "skip" || !oldInstrument) return false;

  const now = new Date();
  if (plan === "rename") {
    await db
      .update(userInstruments)
      .set({ symbol: to, updatedAt: now })
      .where(eq(userInstruments.id, oldInstrument.id));
    return true;
  }

  await db.insert(userInstruments).values({
    userId,
    symbol: to,
    name: oldInstrument.name,
    assetClass: oldInstrument.assetClass,
    pricingTicker: oldInstrument.pricingTicker,
    isin: oldInstrument.isin,
    wkn: oldInstrument.wkn,
    coingeckoId: oldInstrument.coingeckoId,
    quoteVerifiedAt: oldInstrument.quoteVerifiedAt,
    updatedAt: now,
  });
  return true;
}

export async function persistInstrumentForSymbol(
  db: CaptainDb,
  userId: string,
  accountId: string,
  symbol: string,
  name: string | null | undefined,
  instrument?: LogbookInstrumentInput,
): Promise<void> {
  if (isLogbookCashSymbol(symbol) || instrument?.assetClass === "cash") {
    return;
  }

  const accountType = await loadAccountType(db, userId, accountId);
  if (isLedgerLogbookAccountType(accountType ?? undefined)) {
    return;
  }

  const bookSymbol = normalizeLogbookSymbol(symbol);
  const hasInstrument = bookSymbol
    ? await userInstrumentExists(db, userId, bookSymbol)
    : false;
  if (!instrument) {
    if (!hasInstrument) throw new Error("INSTRUMENT_REQUIRED");
    return;
  }

  const validation = validateInstrumentSetup(symbol, {
    assetClass: instrument.assetClass,
    pricingTicker: instrument.pricingTicker,
    isin: instrument.isin ?? "",
    wkn: instrument.wkn ?? "",
    coingeckoId: instrument.coingeckoId ?? "",
  });
  if (!validation.ok) throw new Error("INVALID_INSTRUMENT");

  if (bookSymbol) {
    const inherited = await inheritVerifiedFeedFromSibling(
      db,
      userId,
      bookSymbol,
      name,
      instrument,
      hasInstrument,
    );
    if (inherited) return;
  }

  // Client already blocks save until "Test live quote" succeeds; skip a second
  // external probe here to avoid doubling latency (and Vercel function timeouts).
  const markQuoteVerified = instrument.verifyQuote === true;

  await upsertUserInstrumentInDb(db, userId, {
    symbol,
    name,
    assetClass: instrument.assetClass,
    pricingTicker: instrument.pricingTicker,
    isin: instrument.isin,
    wkn: instrument.wkn,
    coingeckoId: instrument.coingeckoId,
    markQuoteVerified,
  });
}

async function inheritVerifiedFeedFromSibling(
  db: CaptainDb,
  userId: string,
  bookSymbol: string,
  name: string | null | undefined,
  instrument: LogbookInstrumentInput,
  hasInstrument: boolean,
): Promise<boolean> {
  const siblings = await db
    .select({
      symbol: userInstruments.symbol,
      name: userInstruments.name,
      assetClass: userInstruments.assetClass,
      pricingTicker: userInstruments.pricingTicker,
      isin: userInstruments.isin,
      wkn: userInstruments.wkn,
      coingeckoId: userInstruments.coingeckoId,
      quoteVerifiedAt: userInstruments.quoteVerifiedAt,
    })
    .from(userInstruments)
    .where(eq(userInstruments.userId, userId));

  const sibling = pickVerifiedSiblingInstrumentToFollow({
    targetSymbol: bookSymbol,
    payloadPricingTicker: instrument.pricingTicker,
    payloadIsin: instrument.isin,
    payloadWkn: instrument.wkn,
    siblings,
  });
  if (!sibling) return false;

  const existing = siblings.find(
    (row) => normalizeLogbookSymbol(row.symbol) === bookSymbol,
  );
  if (hasInstrument && existing?.quoteVerifiedAt) return false;
  if (
    hasInstrument &&
    existing &&
    !listingLooksLikeSilentNicknameDefault(
      existing.pricingTicker,
      bookSymbol,
    ) &&
    existing.pricingTicker.trim()
  ) {
    return false;
  }

  const source = siblings.find((row) => row.symbol === sibling.symbol);
  if (!source) return false;
  const now = new Date();
  if (existing) {
    await db
      .update(userInstruments)
      .set({
        pricingTicker: source.pricingTicker,
        isin: source.isin,
        wkn: source.wkn,
        coingeckoId: source.coingeckoId,
        quoteVerifiedAt: source.quoteVerifiedAt,
        updatedAt: now,
      })
      .where(
        and(
          eq(userInstruments.userId, userId),
          eq(userInstruments.symbol, existing.symbol),
        ),
      );
    return true;
  }

  await db.insert(userInstruments).values({
    userId,
    symbol: bookSymbol,
    name: name?.trim() || source.name,
    assetClass: source.assetClass,
    pricingTicker: source.pricingTicker,
    isin: source.isin,
    wkn: source.wkn,
    coingeckoId: source.coingeckoId,
    quoteVerifiedAt: source.quoteVerifiedAt,
    updatedAt: now,
  });
  return true;
}

export async function accountExists(
  db: CaptainDb,
  userId: string,
  accountId: string,
) {
  const [row] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
    .limit(1);
  return row != null;
}

async function resolveLogbookAmounts(
  userId: string,
  input: {
    currency?: string;
    transactionDate: string;
    amountNative: number;
    fee?: number;
    tax?: number;
    fxRate?: number | null;
  },
) {
  const profile = await getCaptainProfile(userId);
  const signedNative = Math.abs(input.amountNative);
  return resolveTransactionBaseAmounts({
    currency: input.currency ?? DEFAULT_PORTFOLIO_BASE,
    transactionDate: input.transactionDate,
    amountNative: signedNative,
    fee: input.fee ?? 0,
    tax: input.tax ?? 0,
    fxRate: input.fxRate,
    baseCurrency: profile.baseCurrency,
    getHistoricalFxRate,
  });
}

export async function resolveLedgerWriteAmounts(
  userId: string,
  input: {
    accountType: string | null;
    quantity: number;
    amountFromPayload: number;
    currency?: string;
    transactionDate: string;
    fee?: number;
    tax?: number;
    fxRate?: number | null;
  },
): Promise<TransactionBaseAmounts> {
  const profile = await getCaptainProfile(userId);
  const base =
    profile.baseCurrency.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  const fee = input.fee ?? 0;
  const tax = input.tax ?? 0;
  const accountType = input.accountType ?? undefined;

  if (isBtcWalletAccountType(accountType)) {
    // Quantity is BTC units; amount fields are portfolio-base fiat cost.
    // Currency must be base (never "BTC") so G/V does not show a false FX badge.
    const amountBase = Math.abs(input.amountFromPayload);
    if (!(amountBase > 0)) throw new Error("INVALID_AMOUNT");
    return {
      currency: base,
      fxRate: 1,
      amountNative: amountBase,
      amountBase,
      feeBase: fee,
      taxBase: tax,
    };
  }

  if (isFiatLedgerAccountType(accountType)) {
    const currency = (input.currency ?? base).trim().toUpperCase();
    const nativeAmount = Math.abs(input.quantity);
    if (currency === base) {
      return {
        currency,
        fxRate: 1,
        amountNative: nativeAmount,
        amountBase: nativeAmount,
        feeBase: fee,
        taxBase: tax,
      };
    }

    // Multi-fiat cash: quantity = native, amountFromPayload = portfolio base.
    const amountBase = Math.abs(input.amountFromPayload);
    if (!(amountBase > 0)) throw new Error("INVALID_AMOUNT");
    // Source of truth is the two user amounts — always recompute FX (ignore stale lock).
    const fxRate =
      nativeAmount > 0
        ? amountBase / nativeAmount
        : input.fxRate && input.fxRate > 0
          ? input.fxRate
          : 1;
    return {
      currency,
      fxRate,
      amountNative: nativeAmount,
      amountBase,
      feeBase: fee * fxRate,
      taxBase: tax * fxRate,
    };
  }

  return resolveLogbookAmounts(userId, {
    currency: input.currency,
    transactionDate: input.transactionDate,
    amountNative: input.amountFromPayload,
    fee,
    tax,
    fxRate: input.fxRate,
  });
}

export async function resolveTradeWriteAmounts(
  userId: string,
  input: {
    accountType: string | null;
    transactionType: TransactionType;
    symbol: string;
    amountFromPayload: number;
    currency?: string;
    transactionDate: string;
    fee?: number;
    tax?: number;
    fxRate?: number | null;
  },
): Promise<TransactionBaseAmounts> {
  const profile = await getCaptainProfile(userId);
  const base =
    profile.baseCurrency.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;

  if (
    isBtcExchangeOpeningBalanceForm(
      input.accountType ?? undefined,
      input.transactionType,
      input.symbol,
    )
  ) {
    if (!(Math.abs(input.amountFromPayload) > 0)) {
      throw new Error("INVALID_AMOUNT");
    }
    return resolveBtcExchangeOpeningBaseAmounts({
      baseCurrency: base,
      amountBase: input.amountFromPayload,
      fee: input.fee,
      tax: input.tax,
    });
  }

  return resolveLogbookAmounts(userId, {
    currency: input.currency,
    transactionDate: input.transactionDate,
    amountNative: input.amountFromPayload,
    fee: input.fee,
    tax: input.tax,
    fxRate: input.fxRate,
  });
}
