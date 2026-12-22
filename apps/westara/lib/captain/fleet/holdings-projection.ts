import "server-only";

import { createHash } from "node:crypto";

import { and, eq, inArray, ne, sql } from "drizzle-orm";

import type { AssetClass } from "@/lib/captain/core/types";
import {
  computeHoldingMetrics,
  normalizeHoldingSymbol,
  toDecimalString,
} from "@/lib/captain/fleet/fleet-holdings-shared";
import { resolveHoldingCurrency } from "@/lib/captain/fleet/holdings-currency-shared";
import { resolveRebuiltHoldingName } from "@/lib/captain/fleet/holdings-display-name-shared";
import {
  type CostBasisMethod,
  computeCashPositionFromEvents,
  computePositionFromEvents,
  type LogbookPositionEvent,
  openingBalanceImportHash,
  POSITION_QTY_EPSILON,
} from "@/lib/captain/fleet/holdings-from-logbook-shared";
import {
  accountIdsFromHoldingKeys,
  openingBalanceBookCurrency,
  openingBalanceLedgerAmounts,
  pickCanonicalOpeningBalanceId,
  shouldPruneOpeningBalance,
} from "@/lib/captain/fleet/holdings-opening-balance-shared";
import { loadCostBasisMethod } from "@/lib/captain/ledger/cost-basis-method";
import { normalizeLedgerEventDate } from "@/lib/captain/ledger/stock-split-shared";
import {
  isLogbookCashSymbol,
  resolveHoldingAssetClass,
} from "@/lib/captain/pricing/instrument-shared";
import { applyCachedPricesInDb } from "@/lib/captain/pricing/price-service";
import { openingBalanceKeepsSign } from "@/lib/captain/reports/transaction-quantity-shared";
import { withUserDb } from "@/lib/db";
import { assetClassForDbWrite } from "@/lib/db/asset-class-compat";
import {
  accounts,
  holdings,
  transactions,
  userInstruments,
} from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type HoldingImportMetadata = {
  accountId: string;
  symbol: string;
  name?: string | null;
  isin?: string | null;
  wkn?: string | null;
  assetClass: AssetClass;
  currency?: string;
  lastPrice?: number | null;
  sector?: string | null;
  roic?: number | null;
  ev?: number | null;
  ebitda?: number | null;
  notes?: string | null;
  momentumScore?: number | null;
  momentumSignal?: "strong" | "neutral" | "weak" | null;
  weightPct?: number | null;
};

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function stableOpeningBalanceHash(accountId: string, symbol: string): string {
  const payload = openingBalanceImportHash(accountId, symbol);
  return createHash("sha256").update(payload).digest("hex");
}

function latestTransactionName(
  rows: Array<{
    name: string | null;
    transactionDate: string;
    createdAt: Date;
  }>,
): string | null {
  const sorted = [...rows].sort((a, b) => {
    const keyA = `${a.transactionDate}|${a.createdAt.toISOString()}`;
    const keyB = `${b.transactionDate}|${b.createdAt.toISOString()}`;
    return keyB.localeCompare(keyA);
  });
  for (const row of sorted) {
    const name = row.name?.trim();
    if (name) return name;
  }
  return null;
}

function mapTransactionEvents(
  rows: Array<{
    transactionType: string;
    quantity: string | number;
    price: string | number | null;
    amountEur: string | number;
    fee: string | number | null;
    feeBase: string | number | null;
    transactionDate: string;
    createdAt: Date;
    notes?: string | null;
  }>,
): LogbookPositionEvent[] {
  return rows.map((row) => ({
    transactionType: row.transactionType,
    quantity: num(row.quantity) ?? 0,
    price: num(row.price),
    amountEur: num(row.amountEur) ?? 0,
    fee: num(row.fee) ?? 0,
    feeBase: num(row.feeBase) ?? num(row.fee) ?? undefined,
    transactionDate: normalizeLedgerEventDate(row.transactionDate),
    createdAt: row.createdAt,
    notes: row.notes,
  }));
}

async function loadExistingHolding(
  db: CaptainDb,
  userId: string,
  accountId: string,
  symbol: string,
) {
  const [row] = await db
    .select()
    .from(holdings)
    .where(
      and(
        eq(holdings.userId, userId),
        eq(holdings.accountId, accountId),
        eq(holdings.symbol, symbol),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function rebuildHoldingForSymbol(
  db: CaptainDb,
  userId: string,
  accountId: string,
  symbolInput: string,
  metadata?: Partial<HoldingImportMetadata>,
  costBasisMethod?: CostBasisMethod,
): Promise<"updated" | "removed" | "unchanged"> {
  const symbol = normalizeHoldingSymbol(symbolInput);
  if (!symbol) return "unchanged";

  const method = costBasisMethod ?? (await loadCostBasisMethod(db, userId));

  const txRows = await db
    .select({
      transactionType: transactions.transactionType,
      quantity: transactions.quantity,
      price: transactions.price,
      amountEur: transactions.amountEur,
      fee: transactions.fee,
      feeBase: transactions.feeBase,
      currency: transactions.currency,
      transactionDate: transactions.transactionDate,
      createdAt: transactions.createdAt,
      name: transactions.name,
      notes: transactions.notes,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.accountId, accountId),
        // Case-insensitive — legacy / unnormalized logbook symbols must still
        // rebuild (eq alone zeros the position when casing drifts).
        sql`upper(${transactions.symbol}) = ${symbol}`,
      ),
    );

  const existing = await loadExistingHolding(db, userId, accountId, symbol);
  const [userInstrument] = await db
    .select({
      assetClass: userInstruments.assetClass,
      name: userInstruments.name,
      pricingTicker: userInstruments.pricingTicker,
    })
    .from(userInstruments)
    .where(
      and(
        eq(userInstruments.userId, userId),
        eq(userInstruments.symbol, symbol),
      ),
    )
    .limit(1);
  // Cash is signed cash-flow (may go negative); securities stay long-only.
  const computed = isLogbookCashSymbol(symbol)
    ? computeCashPositionFromEvents(mapTransactionEvents(txRows))
    : computePositionFromEvents(mapTransactionEvents(txRows), method);

  if (Math.abs(computed.quantity) <= POSITION_QTY_EPSILON) {
    if (!existing) return "unchanged";
    await db
      .delete(holdings)
      .where(and(eq(holdings.id, existing.id), eq(holdings.userId, userId)));
    return "removed";
  }

  // Portfolio-base mark when present (after MTM). Do not treat native as base.
  const lastPriceBase =
    metadata?.lastPrice !== undefined
      ? metadata.lastPrice
      : existing?.lastPrice != null
        ? Number(existing.lastPrice)
        : null;
  const lastPriceNative =
    existing?.lastPriceNative != null
      ? Number(existing.lastPriceNative)
      : lastPriceBase;
  const [accountRow] = await db
    .select({
      nativeCurrency: accounts.nativeCurrency,
      accountType: accounts.accountType,
    })
    .from(accounts)
    .where(eq(accounts.id, accountId))
    .limit(1);

  const assetClass = resolveHoldingAssetClass({
    symbol,
    metadataAssetClass: metadata?.assetClass,
    userInstrumentAssetClass: userInstrument?.assetClass as
      | AssetClass
      | undefined,
    existingAssetClass: existing?.assetClass as AssetClass | undefined,
    accountType: accountRow?.accountType,
  });
  const dbAssetClass = await assetClassForDbWrite(db, assetClass);

  const currency = resolveHoldingCurrency({
    metadataCurrency: metadata?.currency,
    events: txRows.map((row) => ({
      transactionType: row.transactionType,
      quantity: num(row.quantity) ?? 0,
      currency: row.currency,
      transactionDate: normalizeLedgerEventDate(row.transactionDate),
      createdAt: row.createdAt,
      notes: row.notes,
    })),
    pricingTicker: userInstrument?.pricingTicker ?? null,
    assetClass,
    existingCurrency: existing?.currency,
    accountNativeCurrency: String(accountRow?.nativeCurrency ?? "EUR"),
  });

  // When book currency flips (e.g. sticky USD → EUR Xetra lots), drop native
  // marks so applyCachedPricesInDb re-stamps in the correct unit.
  const currencyChanged =
    existing?.currency != null &&
    String(existing.currency).trim().toUpperCase() !== currency;
  const lastPriceNativeForWrite = currencyChanged ? null : lastPriceNative;
  const lastPriceBaseForWrite = currencyChanged ? null : lastPriceBase;

  // Portfolio-base remaining-lot cost only (amountEur path). Never fall back to
  // native avgCost here — that would store CAD/USD totals as EUR Einstand.
  const costBasisBase =
    computed.avgCostBase != null
      ? computed.quantity * computed.avgCostBase
      : null;
  // Unrealized vs lastPriceBase: prefer base unit cost when present.
  // Native avgCost stays for UI; applyCachedPricesInDb refreshes marks after batch rebuild.
  const unitForMetrics = computed.avgCostBase ?? computed.avgCost;
  const metrics = computeHoldingMetrics(
    computed.quantity,
    unitForMetrics,
    lastPriceBaseForWrite,
  );

  const values = {
    userId,
    accountId,
    symbol,
    name: resolveRebuiltHoldingName({
      metadataNameProvided: metadata?.name !== undefined,
      metadataName: metadata?.name,
      existingName: existing?.name,
      latestTransactionName: latestTransactionName(txRows),
      instrumentName: userInstrument?.name,
    }),
    assetClass: dbAssetClass,
    currency,
    quantity: String(computed.quantity),
    // Native per-share cost (trade currency). Do not overwrite with base —
    // Fleet displays avgCost with holdings.currency (e.g. CAD books).
    avgCost: toDecimalString(computed.avgCost),
    // Portfolio-base Einstand only — null when amountEur path missing (no native fallback).
    costBasis: toDecimalString(costBasisBase),
    costBasisBase: toDecimalString(costBasisBase),
    lastPriceNative: toDecimalString(lastPriceNativeForWrite),
    lastPrice: toDecimalString(lastPriceBaseForWrite),
    marketValue: toDecimalString(metrics.marketValue),
    unrealizedPnl: toDecimalString(metrics.unrealizedPnl),
    unrealizedPct: toDecimalString(metrics.unrealizedPct),
    weightPct:
      metadata?.weightPct !== undefined
        ? toDecimalString(metadata.weightPct)
        : (existing?.weightPct ?? null),
    sector:
      metadata?.sector !== undefined
        ? metadata.sector
        : (existing?.sector ?? null),
    roic:
      metadata?.roic !== undefined
        ? toDecimalString(metadata.roic)
        : (existing?.roic ?? null),
    ev:
      metadata?.ev !== undefined
        ? toDecimalString(metadata.ev)
        : (existing?.ev ?? null),
    ebitda:
      metadata?.ebitda !== undefined
        ? toDecimalString(metadata.ebitda)
        : (existing?.ebitda ?? null),
    notes:
      metadata?.notes !== undefined
        ? metadata.notes
        : (existing?.notes ?? null),
    momentumScore:
      metadata?.momentumScore !== undefined
        ? toDecimalString(metadata.momentumScore)
        : (existing?.momentumScore ?? null),
    momentumSignal:
      metadata?.momentumSignal !== undefined
        ? metadata.momentumSignal
        : (existing?.momentumSignal ?? null),
    priceUpdatedAt: existing?.priceUpdatedAt ?? null,
    updatedAt: new Date(),
  };

  if (!existing) {
    await db.insert(holdings).values(values);
    return "updated";
  }

  await db
    .update(holdings)
    .set(values)
    .where(and(eq(holdings.id, existing.id), eq(holdings.userId, userId)));
  return "updated";
}

export async function rebuildHoldingsForKeys(
  userId: string,
  keys: Array<{ accountId: string; symbol: string }>,
): Promise<void> {
  const seen = new Set<string>();
  const unique = keys.filter((key) => {
    const id = `${key.accountId}:${normalizeHoldingSymbol(key.symbol)}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return normalizeHoldingSymbol(key.symbol).length > 0;
  });
  if (unique.length === 0) return;

  await withUserDb(userId, async (db) => {
    const method = await loadCostBasisMethod(db, userId);
    for (const key of unique) {
      await rebuildHoldingForSymbol(
        db,
        userId,
        key.accountId,
        key.symbol,
        undefined,
        method,
      );
    }
    await applyCachedPricesInDb(db, userId);
  });
}

/**
 * Count-only probe before a credit_card holdings rebuild: how many card
 * holdings exist, and how many still need asset_class → other. Never writes.
 */
export async function countCreditCardHoldingsNeedingRebuildWithDb(
  db: CaptainDb,
  userIds: readonly string[],
): Promise<{ creditCardHoldings: number; needingReclass: number }> {
  const rows = await db
    .select({
      assetClass: holdings.assetClass,
    })
    .from(holdings)
    .innerJoin(accounts, eq(holdings.accountId, accounts.id))
    .where(
      and(
        ledgerUserIdPredicate(holdings.userId, userIds),
        eq(accounts.accountType, "credit_card"),
      ),
    );
  let needingReclass = 0;
  for (const row of rows) {
    if (String(row.assetClass) !== "other") needingReclass += 1;
  }
  return {
    creditCardHoldings: rows.length,
    needingReclass,
  };
}

export async function countCreditCardHoldingsNeedingRebuild(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ creditCardHoldings: number; needingReclass: number }> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  // Read-only probe: count across every person in filterUserIds so ?person=all
  // includes the whole household, not only writeUserId ?? actor.
  return withHouseholdLedgerDb(scope, async (db) =>
    countCreditCardHoldingsNeedingRebuildWithDb(db, scope.filterUserIds),
  );
}

export async function rebuildAllHoldingsWithDb(
  db: CaptainDb,
  userId: string,
): Promise<{ updated: number; removed: number }> {
  const method = await loadCostBasisMethod(db, userId);
  const pairs = await db
    .selectDistinct({
      accountId: transactions.accountId,
      symbol: transactions.symbol,
    })
    .from(transactions)
    .where(eq(transactions.userId, userId));

  const existingHoldings = await db
    .select({
      accountId: holdings.accountId,
      symbol: holdings.symbol,
    })
    .from(holdings)
    .where(eq(holdings.userId, userId));

  const keys = new Map<string, { accountId: string; symbol: string }>();
  for (const pair of pairs) {
    keys.set(`${pair.accountId}:${pair.symbol}`, pair);
  }
  for (const row of existingHoldings) {
    keys.set(`${row.accountId}:${row.symbol}`, row);
  }

  let updated = 0;
  let removed = 0;
  for (const key of keys.values()) {
    const result = await rebuildHoldingForSymbol(
      db,
      userId,
      key.accountId,
      key.symbol,
      undefined,
      method,
    );
    if (result === "updated") updated += 1;
    if (result === "removed") removed += 1;
  }

  if (updated > 0 || removed > 0) {
    await applyCachedPricesInDb(db, userId);
  }

  return { updated, removed };
}

export async function rebuildAllHoldings(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ updated: number; removed: number }> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  return withHouseholdLedgerWrite(scope, async (db) =>
    rebuildAllHoldingsWithDb(db, userId),
  );
}

export async function applyHoldingImportMetadataWithDb(
  db: CaptainDb,
  userId: string,
  rows: HoldingImportMetadata[],
): Promise<void> {
  if (rows.length === 0) return;

  for (const row of rows) {
    const symbol = normalizeHoldingSymbol(row.symbol);
    if (!symbol) continue;

    const existing = await loadExistingHolding(
      db,
      userId,
      row.accountId,
      symbol,
    );
    if (!existing) continue;

    const lastPrice =
      row.lastPrice !== undefined
        ? row.lastPrice
        : existing.lastPrice != null
          ? Number(existing.lastPrice)
          : null;
    const quantity = Number(existing.quantity);
    const avgCost = existing.avgCost != null ? Number(existing.avgCost) : null;
    const metrics = computeHoldingMetrics(quantity, avgCost, lastPrice);

    await db
      .update(holdings)
      .set({
        name: row.name?.trim() || existing.name,
        assetClass: row.assetClass,
        lastPrice: toDecimalString(lastPrice),
        marketValue: toDecimalString(metrics.marketValue),
        unrealizedPnl: toDecimalString(metrics.unrealizedPnl),
        unrealizedPct: toDecimalString(metrics.unrealizedPct),
        weightPct: toDecimalString(row.weightPct ?? null),
        sector: row.sector ?? existing.sector,
        roic: toDecimalString(row.roic ?? null),
        ev: toDecimalString(row.ev ?? null),
        ebitda: toDecimalString(row.ebitda ?? null),
        notes: row.notes ?? existing.notes,
        momentumScore: toDecimalString(row.momentumScore ?? null),
        momentumSignal: row.momentumSignal ?? existing.momentumSignal,
        updatedAt: new Date(),
      })
      .where(eq(holdings.id, existing.id));
  }

  await applyCachedPricesInDb(db, userId);
}

export async function applyHoldingImportMetadata(
  userId: string,
  rows: HoldingImportMetadata[],
): Promise<void> {
  if (rows.length === 0) return;
  await withUserDb(userId, async (db) =>
    applyHoldingImportMetadataWithDb(db, userId, rows),
  );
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

/**
 * Cash opening that the next snapshot will overwrite. Null on the first write.
 * `forUpdate` row-locks every opening sibling (call after the account lock).
 */
export async function readCanonicalCashOpeningBalance(
  db: CaptainDb,
  userId: string,
  accountId: string,
  symbolInput: string,
  options?: { forUpdate?: boolean },
): Promise<{
  id: string;
  /** Other opening rows for account+symbol (duplicates the upsert collapses). */
  siblingIds: string[];
  quantity: number;
  notes: string | null;
  transactionDate: string;
} | null> {
  const symbol = normalizeHoldingSymbol(symbolInput);
  if (!symbol || !isLogbookCashSymbol(symbol)) return null;
  const query = db
    .select({
      id: transactions.id,
      importHash: transactions.importHash,
      transactionDate: transactions.transactionDate,
      quantity: transactions.quantity,
      notes: transactions.notes,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.accountId, accountId),
        sql`upper(${transactions.symbol}) = ${symbol}`,
        eq(transactions.transactionType, "opening_balance"),
      ),
    );
  const siblings = options?.forUpdate ? await query.for("update") : await query;
  const canonicalId = pickCanonicalOpeningBalanceId(
    siblings.map((row) => ({
      id: row.id,
      importHash: row.importHash,
      transactionDate: String(row.transactionDate),
    })),
    stableOpeningBalanceHash(accountId, symbol),
  );
  if (!canonicalId) return null;
  const row = siblings.find((item) => item.id === canonicalId);
  if (!row) return null;
  const quantity = Number(row.quantity);
  if (!Number.isFinite(quantity)) return null;
  return {
    id: row.id,
    siblingIds: siblings
      .map((item) => item.id)
      .filter((id) => id !== canonicalId),
    quantity,
    notes: row.notes,
    transactionDate: String(row.transactionDate).slice(0, 10),
  };
}

type OpeningBalanceInput = {
  accountId: string;
  symbol: string;
  name?: string | null;
  quantity: number;
  avgCost?: number | null;
  transactionDate: string;
  notes?: string | null;
  /** Native → profile-base FX. Defaults to 1 when omitted. */
  fxRate?: number | null;
  /** Portfolio-base notional (`amount_eur`). Defaults to qty × price. */
  amountBase?: number | null;
};

/**
 * Row values `upsertOpeningBalanceTransaction` writes. Null when the input is
 * not writable (no symbol, non-finite or disallowed negative quantity).
 */
export function openingBalanceTransactionValues(
  userId: string,
  input: OpeningBalanceInput,
) {
  const symbol = normalizeHoldingSymbol(input.symbol);
  // Allow 0 (clear cash) and signed cash (Giro overdraft). Equities stay >= 0.
  if (!symbol || !Number.isFinite(input.quantity)) return null;
  const cashSymbol = isLogbookCashSymbol(symbol);
  if (input.quantity < 0 && !openingBalanceKeepsSign({ symbol })) return null;

  const price = input.avgCost ?? null;
  const { amountBaseAbs, fxRate } = openingBalanceLedgerAmounts({
    quantity: input.quantity,
    avgCost: price,
    fxRate: input.fxRate,
    amountBase: input.amountBase,
  });
  const importHash = stableOpeningBalanceHash(input.accountId, symbol);
  const currency = openingBalanceBookCurrency(symbol, cashSymbol);
  const absAmount = String(amountBaseAbs);

  return {
    symbol,
    cashSymbol,
    importHash,
    values: {
      userId,
      accountId: input.accountId,
      symbol,
      name: input.name?.trim() || null,
      transactionType: "opening_balance" as const,
      transactionDate: input.transactionDate,
      quantity: String(input.quantity),
      price: toDecimalString(price),
      amount: absAmount,
      amountEur: absAmount,
      fee: "0",
      tax: "0",
      feeBase: "0",
      taxBase: "0",
      currency,
      fxRate: String(fxRate),
      notes: input.notes?.trim() || null,
      importHash,
      updatedAt: new Date(),
    },
  };
}

export async function upsertOpeningBalanceTransaction(
  db: CaptainDb,
  userId: string,
  input: OpeningBalanceInput,
): Promise<void> {
  const built = openingBalanceTransactionValues(userId, input);
  if (!built) return;
  const { symbol, cashSymbol, importHash, values } = built;

  // Cash: claim any existing opening_balance for account+symbol (manual or prior
  // snapshot) so re-import does not stack duplicate openings. Equities: hash only.
  const siblings = cashSymbol
    ? await db
        .select({
          id: transactions.id,
          importHash: transactions.importHash,
          transactionDate: transactions.transactionDate,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, input.accountId),
            // Case-insensitive — legacy rows may not be normalized.
            sql`upper(${transactions.symbol}) = ${symbol}`,
            eq(transactions.transactionType, "opening_balance"),
          ),
        )
    : await db
        .select({
          id: transactions.id,
          importHash: transactions.importHash,
          transactionDate: transactions.transactionDate,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.importHash, importHash),
          ),
        )
        .limit(1);

  const canonicalId = pickCanonicalOpeningBalanceId(
    siblings.map((row) => ({
      id: row.id,
      importHash: row.importHash,
      transactionDate: String(row.transactionDate),
    })),
    importHash,
  );

  if (canonicalId) {
    await db
      .update(transactions)
      .set(values)
      .where(eq(transactions.id, canonicalId));

    // Collapse extra cash openings left from manual + import race.
    if (cashSymbol && siblings.length > 1) {
      const extraIds = siblings
        .map((row) => row.id)
        .filter((id) => id !== canonicalId);
      if (extraIds.length > 0) {
        await db
          .delete(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              inArray(transactions.id, extraIds),
            ),
          );
      }
    }
    return;
  }

  try {
    await db.insert(transactions).values(values);
  } catch (error) {
    // Concurrent cash snapshot / holdings seed: unique (user_id, account_id, import_hash).
    if (!isPostgresUniqueViolation(error)) throw error;
    await db
      .update(transactions)
      .set(values)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.importHash, importHash),
        ),
      );
  }
}

export async function pruneOpeningBalancesNotInKeys(
  db: CaptainDb,
  userId: string,
  keys: Set<string>,
): Promise<number> {
  const accountsInImport = accountIdsFromHoldingKeys(keys);
  if (accountsInImport.size === 0) return 0;

  const openingBalances = await db
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      symbol: transactions.symbol,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.transactionType, "opening_balance"),
      ),
    );

  let removed = 0;
  for (const row of openingBalances) {
    if (
      !shouldPruneOpeningBalance({
        accountId: row.accountId,
        symbol: row.symbol,
        keys,
        accountsInImport,
        isCashSymbol: isLogbookCashSymbol(row.symbol),
      })
    ) {
      continue;
    }
    await db.delete(transactions).where(eq(transactions.id, row.id));
    removed += 1;
  }
  return removed;
}

export async function accountSymbolHasTradeHistory(
  db: CaptainDb,
  userId: string,
  accountId: string,
  symbol: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.accountId, accountId),
        eq(transactions.symbol, symbol),
        ne(transactions.transactionType, "opening_balance"),
      ),
    )
    .limit(1);
  return row != null;
}

export async function backfillOrphanHoldingsToOpeningBalance(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ created: number; rebuilt: { updated: number; removed: number } }> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  return withHouseholdLedgerWrite(scope, async (db) => {
    const existingHoldings = await db
      .select({
        accountId: holdings.accountId,
        symbol: holdings.symbol,
        name: holdings.name,
        quantity: holdings.quantity,
        avgCost: holdings.avgCost,
        createdAt: holdings.createdAt,
      })
      .from(holdings)
      .where(eq(holdings.userId, userId));

    let created = 0;
    const today = new Date().toISOString().slice(0, 10);

    for (const holding of existingHoldings) {
      const symbol = normalizeHoldingSymbol(holding.symbol);
      const qty = num(holding.quantity) ?? 0;
      if (qty <= POSITION_QTY_EPSILON) continue;

      const [anyTx] = await db
        .select({ id: transactions.id })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, holding.accountId),
            eq(transactions.symbol, symbol),
          ),
        )
        .limit(1);

      if (anyTx) continue;

      await upsertOpeningBalanceTransaction(db, userId, {
        accountId: holding.accountId,
        symbol,
        name: holding.name,
        quantity: qty,
        avgCost: num(holding.avgCost),
        transactionDate:
          holding.createdAt instanceof Date
            ? holding.createdAt.toISOString().slice(0, 10)
            : today,
        notes: "Backfilled from fleet holding",
      });
      created += 1;
    }

    let updated = 0;
    let removed = 0;
    const keys = new Map<string, { accountId: string; symbol: string }>();
    for (const holding of existingHoldings) {
      keys.set(`${holding.accountId}:${holding.symbol}`, {
        accountId: holding.accountId,
        symbol: holding.symbol,
      });
    }
    for (const key of keys.values()) {
      const result = await rebuildHoldingForSymbol(
        db,
        userId,
        key.accountId,
        key.symbol,
      );
      if (result === "updated") updated += 1;
      if (result === "removed") removed += 1;
    }

    if (updated > 0 || removed > 0) {
      await applyCachedPricesInDb(db, userId);
    }

    return { created, rebuilt: { updated, removed } };
  });
}

export async function deletePositionTransactions(
  db: CaptainDb,
  userId: string,
  accountId: string,
  symbolInput: string,
): Promise<number> {
  const symbol = normalizeHoldingSymbol(symbolInput);
  if (!symbol) return 0;

  const deleted = await db
    .delete(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.accountId, accountId),
        eq(transactions.symbol, symbol),
      ),
    )
    .returning({ id: transactions.id });

  return deleted.length;
}

export async function listDistinctTransactionKeys(
  db: CaptainDb,
  userId: string,
  transactionIds: string[],
): Promise<Array<{ accountId: string; symbol: string }>> {
  if (transactionIds.length === 0) return [];

  const rows = await db
    .selectDistinct({
      accountId: transactions.accountId,
      symbol: transactions.symbol,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        inArray(transactions.id, transactionIds),
      ),
    );

  return rows;
}
