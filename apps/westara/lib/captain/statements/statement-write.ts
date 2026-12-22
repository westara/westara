import "server-only";

import { and, eq, ne, or, sql } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  accountCreateContext,
  insertAccountSettingsInDb,
} from "@/lib/captain/accounts/accounts-settings-write";
import {
  deletePositionTransactions,
  rebuildHoldingForSymbol,
} from "@/lib/captain/fleet/holdings-projection";
import { getFxRatesToBase } from "@/lib/captain/fx/fx-service";
import { amountInBaseCurrency } from "@/lib/captain/fx/fx-shared";
import { upsertUserInstrumentInDb } from "@/lib/captain/pricing/instruments";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  insertLogbookTransactionInDb,
  scheduleXbtLiveMarkRefresh,
} from "@/lib/captain/reports/logbook-transactions-write";
import type {
  StatementCreateInput,
  StatementFundPatch,
  StatementStrategyPatch,
} from "@/lib/captain/statements/statement-input-shared";
import {
  listStatementSleeves,
  type StatementSleeveView,
} from "@/lib/captain/statements/statement-query";
import {
  normalizeStatementCadence,
  parseStatementMix,
  statementAsOfAllowed,
  statementBookSymbol,
  statementOpeningUnitPrice,
  statementTodayIso,
} from "@/lib/captain/statements/statement-shared";
import {
  accounts,
  holdings,
  statementMarks,
  statementSleeves,
  transactions,
  userInstruments,
} from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import { assertSymbolQuotaForSymbols } from "@/lib/entitlements/symbol-quota";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

const STATEMENT_NOTE = "westara:statement";
const QTY_EPSILON = 1e-6;

export type StatementWriteResult =
  | { kind: "strategy"; sleeve: StatementSleeveView }
  | { kind: "fund"; holdingId: string; symbol: string; accountId: string };

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function assertAsOf(asOf: string): void {
  if (!statementAsOfAllowed(asOf, statementTodayIso())) {
    throw new DomainError("INVALID_DATE", { httpStatus: 400 });
  }
}

function assertMix(input: {
  equityPct?: number | null;
  bondPct?: number | null;
  otherPct?: number | null;
}) {
  const parsed = parseStatementMix(input);
  if (!parsed.ok) throw new DomainError("INVALID_MIX", { httpStatus: 400 });
  return parsed.mix;
}

async function resolveDepot(
  db: CaptainDb,
  userId: string,
  context: Awaited<ReturnType<typeof accountCreateContext>>,
  input: {
    accountId?: string;
    accountName?: string;
    managerLabel?: string;
    currency?: string;
  },
): Promise<{ id: string; currency: string }> {
  if (input.accountId) {
    const [row] = await db
      .select({
        id: accounts.id,
        accountType: accounts.accountType,
        nativeCurrency: accounts.nativeCurrency,
        statementBook: accounts.statementBook,
      })
      .from(accounts)
      .where(and(eq(accounts.id, input.accountId), eq(accounts.userId, userId)))
      .limit(1);
    if (!row) throw new DomainError("ACCOUNT_NOT_FOUND", { httpStatus: 404 });
    if (row.accountType !== "bank_portfolio") {
      throw new DomainError("NOT_A_DEPOT", { httpStatus: 400 });
    }
    if (row.statementBook !== true) {
      throw new DomainError("NOT_A_STATEMENT_DEPOT", { httpStatus: 400 });
    }
    return {
      id: row.id,
      currency: String(row.nativeCurrency ?? "EUR").toUpperCase(),
    };
  }
  const name = input.accountName?.trim() ?? "";
  if (!name) throw new DomainError("ACCOUNT_REQUIRED", { httpStatus: 400 });
  const created = await insertAccountSettingsInDb(db, userId, context, {
    name,
    accountType: "bank_portfolio",
    nativeCurrency: input.currency?.toUpperCase(),
    institutionName: input.managerLabel?.trim() || null,
    statementBook: true,
  });
  return { id: created.id, currency: created.nativeCurrency };
}

async function writeMark(
  db: CaptainDb,
  userId: string,
  sleeveId: string,
  value: number,
  asOf: string,
): Promise<void> {
  await db
    .insert(statementMarks)
    .values({
      userId,
      sleeveId,
      valueNative: String(value),
      asOf,
    })
    .onConflictDoUpdate({
      target: [statementMarks.sleeveId, statementMarks.asOf],
      set: { valueNative: String(value) },
    });
}

async function loadFxContextForFundWrite(
  userId: string,
  currencies: readonly (string | null | undefined)[],
): Promise<{ baseCurrency: string; rates: Map<string, number> }> {
  const profile = await getCaptainProfile(userId);
  const baseCurrency = profile.baseCurrency.trim().toUpperCase() || "EUR";
  const unique = new Set<string>([baseCurrency]);
  for (const currency of currencies) {
    const code = currency?.trim().toUpperCase();
    if (code) unique.add(code);
  }
  const rates = await getFxRatesToBase([...unique], baseCurrency);
  return { baseCurrency, rates };
}

async function stampFundHolding(
  db: CaptainDb,
  userId: string,
  accountId: string,
  symbol: string,
  navNative: number,
  currency: string,
  asOf: string,
  fx: { baseCurrency: string; rates: ReadonlyMap<string, number> },
): Promise<string> {
  const [holding] = await db
    .select({
      id: holdings.id,
      quantity: holdings.quantity,
      costBasisBase: holdings.costBasisBase,
    })
    .from(holdings)
    .where(
      and(
        eq(holdings.userId, userId),
        eq(holdings.accountId, accountId),
        sql`upper(${holdings.symbol}) = upper(${symbol})`,
      ),
    )
    .limit(1);
  if (!holding) throw new DomainError("HOLDING_MISSING", { httpStatus: 409 });
  const quantity = num(holding.quantity) ?? 0;
  const navBase = amountInBaseCurrency(
    navNative,
    currency,
    fx.baseCurrency,
    fx.rates,
  );
  if (navBase == null) {
    throw new DomainError("FX_RATE_MISSING", { httpStatus: 409 });
  }
  const costBase = num(holding.costBasisBase);
  const marketValue = quantity * navBase;
  const unrealized = costBase == null ? null : marketValue - costBase;
  const unrealizedPct =
    costBase != null && costBase > 0 && unrealized != null
      ? Math.max(-9999.9999, Math.min(9999.9999, (unrealized / costBase) * 100))
      : null;
  await db
    .update(holdings)
    .set({
      lastPriceNative: String(navNative),
      lastPrice: String(navBase),
      marketValue: marketValue.toFixed(2),
      unrealizedPnl: unrealized == null ? null : unrealized.toFixed(2),
      unrealizedPct: unrealizedPct == null ? null : unrealizedPct.toFixed(4),
      statementAsOf: asOf,
      priceUpdatedAt: new Date(`${asOf}T12:00:00.000Z`),
      assetClass: "other",
      updatedAt: new Date(),
    })
    .where(eq(holdings.id, holding.id));
  return holding.id;
}

async function ensureStatementInstrument(
  db: CaptainDb,
  userId: string,
  symbol: string,
  input: { name: string; isin: string | null; wkn: string | null },
): Promise<void> {
  const [existing] = await db
    .select({ quoteMode: userInstruments.quoteMode })
    .from(userInstruments)
    .where(
      and(
        eq(userInstruments.userId, userId),
        eq(userInstruments.symbol, symbol),
      ),
    )
    .limit(1);
  if (existing && existing.quoteMode !== "statement") {
    throw new DomainError("ALREADY_LISTED", { httpStatus: 409 });
  }
  await upsertUserInstrumentInDb(db, userId, {
    symbol,
    name: input.name,
    assetClass: "other",
    pricingTicker: symbol,
    isin: input.isin,
    wkn: input.wkn,
    quoteMode: "statement",
  });
}

async function bookQuantityDelta(
  db: CaptainDb,
  userId: string,
  input: {
    accountId: string;
    symbol: string;
    name: string;
    currency: string;
    asOf: string;
    nextQuantity: number;
    price: number;
    overrideUnitCost?: number | null;
  },
): Promise<void> {
  const symbolMatch = sql`upper(${holdings.symbol}) = ${input.symbol}`;
  const [holding] = await db
    .select({ quantity: holdings.quantity, avgCost: holdings.avgCost })
    .from(holdings)
    .where(
      and(
        eq(holdings.userId, userId),
        eq(holdings.accountId, input.accountId),
        symbolMatch,
      ),
    )
    .limit(1);
  const current = num(holding?.quantity) ?? 0;
  const delta = input.nextQuantity - current;
  const overrideUnitCost =
    input.overrideUnitCost != null &&
    Number.isFinite(input.overrideUnitCost) &&
    input.overrideUnitCost > 0
      ? input.overrideUnitCost
      : null;
  if (Math.abs(delta) <= QTY_EPSILON && overrideUnitCost == null) return;

  const txSymbol = sql`upper(${transactions.symbol}) = ${input.symbol}`;
  const [otherTrade] = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.accountId, input.accountId),
        txSymbol,
        or(
          sql`${transactions.notes} is null`,
          ne(transactions.notes, STATEMENT_NOTE),
        ),
      ),
    )
    .limit(1);

  if (!otherTrade) {
    await db
      .delete(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, input.accountId),
          txSymbol,
          eq(transactions.notes, STATEMENT_NOTE),
        ),
      );
    const price =
      overrideUnitCost ??
      statementOpeningUnitPrice({
        currentQuantity: current,
        nextQuantity: input.nextQuantity,
        averageCost: num(holding?.avgCost),
        tradePrice: input.price,
      });
    const amount = input.nextQuantity * price;
    await insertLogbookTransactionInDb(db, userId, {
      accountId: input.accountId,
      symbol: input.symbol,
      name: input.name,
      transactionType: "opening_balance",
      transactionDate: input.asOf,
      quantity: input.nextQuantity,
      price,
      amountEur: amount,
      currency: input.currency,
      notes: STATEMENT_NOTE,
      confirmDuplicate: true,
      deferSideEffects: true,
    });
  } else if (Math.abs(delta) > QTY_EPSILON) {
    const transactionType = delta > 0 ? "opening_balance" : "sell";
    const quantity = Math.abs(delta);
    const amount = quantity * input.price;
    await insertLogbookTransactionInDb(db, userId, {
      accountId: input.accountId,
      symbol: input.symbol,
      name: input.name,
      transactionType,
      transactionDate: input.asOf,
      quantity,
      price: input.price,
      amountEur: amount,
      currency: input.currency,
      notes: STATEMENT_NOTE,
      confirmDuplicate: true,
      deferSideEffects: true,
    });
  } else {
    return;
  }
  await rebuildHoldingForSymbol(db, userId, input.accountId, input.symbol);
}

export async function createStatementEntry(
  actorUserId: string,
  input: StatementCreateInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<StatementWriteResult> {
  assertAsOf(input.asOf);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const context = await accountCreateContext(userId, "bank_portfolio");

  if (input.kind === "strategy") {
    const mix = assertMix(input);
    const sleeveId = await withHouseholdLedgerWrite(scope, async (db) => {
      const depot = await resolveDepot(db, userId, context, input);
      const currency = (input.currency ?? depot.currency).toUpperCase();
      const [sleeve] = await db
        .insert(statementSleeves)
        .values({
          userId,
          accountId: depot.id,
          label: input.label.trim(),
          externalRef: input.externalRef?.trim() || null,
          riskLabel: input.riskLabel?.trim() || null,
          managerLabel: input.managerLabel?.trim() || null,
          currency,
          costBasisNative:
            input.costBasis == null ? null : String(input.costBasis),
          equityPct: mix ? String(mix.equityPct) : null,
          bondPct: mix ? String(mix.bondPct) : null,
          otherPct: mix ? String(mix.otherPct) : null,
          notes: input.notes?.trim() || null,
          cadence: normalizeStatementCadence(input.cadence),
        })
        .returning({ id: statementSleeves.id });
      if (!sleeve) throw new DomainError("CREATE_FAILED", { httpStatus: 500 });
      await writeMark(db, userId, sleeve.id, input.value, input.asOf);
      return sleeve.id;
    });
    const sleeves = await listStatementSleeves(actorUserId, personFilter);
    const sleeve = sleeves.find((row) => row.id === sleeveId);
    if (!sleeve) throw new DomainError("CREATE_FAILED", { httpStatus: 500 });
    return { kind: "strategy", sleeve };
  }

  const isin = input.isin?.trim().toUpperCase() || null;
  const wkn = input.wkn?.trim().toUpperCase() || null;
  const symbol = statementBookSymbol({ isin, wkn });
  if (!symbol)
    throw new DomainError("IDENTIFIER_REQUIRED", { httpStatus: 400 });
  await assertSymbolQuotaForSymbols(userId, [symbol]);
  const cost = input.costPerShare ?? input.nav;

  let depotCurrencyHint = input.currency;
  const existingAccountId = input.accountId;
  if (!depotCurrencyHint && existingAccountId) {
    const [existingAccount] = await withHouseholdLedgerDb(scope, (db) =>
      db
        .select({ nativeCurrency: accounts.nativeCurrency })
        .from(accounts)
        .where(
          and(eq(accounts.id, existingAccountId), eq(accounts.userId, userId)),
        )
        .limit(1),
    );
    depotCurrencyHint = existingAccount?.nativeCurrency ?? undefined;
  }
  const fx = await loadFxContextForFundWrite(userId, [
    input.currency,
    depotCurrencyHint,
  ]);

  const booked = await withHouseholdLedgerWrite(scope, async (db) => {
    const depot = await resolveDepot(db, userId, context, input);
    const currency = (input.currency ?? depot.currency).toUpperCase();
    await ensureStatementInstrument(db, userId, symbol, {
      name: input.name.trim(),
      isin,
      wkn,
    });
    await bookQuantityDelta(db, userId, {
      accountId: depot.id,
      symbol,
      name: input.name.trim(),
      currency,
      asOf: input.asOf,
      nextQuantity: input.quantity,
      price: cost,
    });
    const holdingId = await stampFundHolding(
      db,
      userId,
      depot.id,
      symbol,
      input.nav,
      currency,
      input.asOf,
      fx,
    );
    if (input.replaceStrategyId) {
      const removed = await db
        .delete(statementSleeves)
        .where(
          and(
            eq(statementSleeves.id, input.replaceStrategyId),
            eq(statementSleeves.userId, userId),
          ),
        )
        .returning({ id: statementSleeves.id });
      if (removed.length === 0) {
        throw new DomainError("NOT_FOUND", { httpStatus: 404 });
      }
    }
    return { holdingId, accountId: depot.id };
  });
  scheduleXbtLiveMarkRefresh(userId, [symbol], "transaction_create");
  return { kind: "fund", symbol, ...booked };
}

export async function updateStatementStrategy(
  actorUserId: string,
  sleeveId: string,
  patch: StatementStrategyPatch,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<StatementSleeveView> {
  if (patch.asOf != null) {
    assertAsOf(patch.asOf);
  }
  if (patch.previousAsOf != null) {
    assertAsOf(patch.previousAsOf);
  }
  const mix =
    patch.equityPct !== undefined ||
    patch.bondPct !== undefined ||
    patch.otherPct !== undefined
      ? assertMix(patch)
      : undefined;
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  await withHouseholdLedgerWrite(scope, async (db) => {
    const [existing] = await db
      .select({ id: statementSleeves.id })
      .from(statementSleeves)
      .where(
        and(
          eq(statementSleeves.id, sleeveId),
          eq(statementSleeves.userId, userId),
        ),
      )
      .limit(1);
    if (!existing) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    await db
      .update(statementSleeves)
      .set({
        ...(patch.label ? { label: patch.label.trim() } : {}),
        ...(patch.externalRef !== undefined
          ? { externalRef: patch.externalRef?.trim() || null }
          : {}),
        ...(patch.riskLabel !== undefined
          ? { riskLabel: patch.riskLabel?.trim() || null }
          : {}),
        ...(patch.managerLabel !== undefined
          ? { managerLabel: patch.managerLabel?.trim() || null }
          : {}),
        ...(patch.costBasis !== undefined
          ? {
              costBasisNative:
                patch.costBasis == null ? null : String(patch.costBasis),
            }
          : {}),
        ...(patch.cadence
          ? { cadence: normalizeStatementCadence(patch.cadence) }
          : {}),
        ...(patch.notes !== undefined
          ? { notes: patch.notes?.trim() || null }
          : {}),
        ...(patch.includeInTotal !== undefined
          ? { includeInTotal: patch.includeInTotal }
          : {}),
        ...(mix !== undefined
          ? {
              equityPct: mix ? String(mix.equityPct) : null,
              bondPct: mix ? String(mix.bondPct) : null,
              otherPct: mix ? String(mix.otherPct) : null,
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(statementSleeves.id, sleeveId));
    if (patch.value != null && patch.asOf != null) {
      if (patch.previousAsOf != null && patch.previousAsOf !== patch.asOf) {
        const [collision] = await db
          .select({ asOf: statementMarks.asOf })
          .from(statementMarks)
          .where(
            and(
              eq(statementMarks.sleeveId, sleeveId),
              eq(statementMarks.userId, userId),
              eq(statementMarks.asOf, patch.asOf),
            ),
          )
          .limit(1);
        if (collision) {
          throw new DomainError("REPORT_DATE_EXISTS", { httpStatus: 409 });
        }
        await db
          .delete(statementMarks)
          .where(
            and(
              eq(statementMarks.sleeveId, sleeveId),
              eq(statementMarks.userId, userId),
              eq(statementMarks.asOf, patch.previousAsOf),
            ),
          );
      }
      await writeMark(db, userId, sleeveId, patch.value, patch.asOf);
    }
  });
  const sleeves = await listStatementSleeves(actorUserId, personFilter);
  const sleeve = sleeves.find((row) => row.id === sleeveId);
  if (!sleeve) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
  return sleeve;
}

export async function deleteStatementStrategyMark(
  actorUserId: string,
  sleeveId: string,
  asOf: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<StatementSleeveView> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  await withHouseholdLedgerWrite(scope, async (db) => {
    const [existing] = await db
      .select({ id: statementSleeves.id })
      .from(statementSleeves)
      .where(
        and(
          eq(statementSleeves.id, sleeveId),
          eq(statementSleeves.userId, userId),
        ),
      )
      .limit(1);
    if (!existing) throw new DomainError("NOT_FOUND", { httpStatus: 404 });

    const marks = await db
      .select({ asOf: statementMarks.asOf })
      .from(statementMarks)
      .where(
        and(
          eq(statementMarks.sleeveId, sleeveId),
          eq(statementMarks.userId, userId),
        ),
      );
    const targetExists = marks.some((mark) => String(mark.asOf) === asOf);
    if (!targetExists) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    if (marks.length <= 1) {
      throw new DomainError("LAST_REPORT_REQUIRED", { httpStatus: 409 });
    }

    await db
      .delete(statementMarks)
      .where(
        and(
          eq(statementMarks.sleeveId, sleeveId),
          eq(statementMarks.userId, userId),
          eq(statementMarks.asOf, asOf),
        ),
      );
    await db
      .update(statementSleeves)
      .set({ updatedAt: new Date() })
      .where(eq(statementSleeves.id, sleeveId));
  });
  const sleeves = await listStatementSleeves(actorUserId, personFilter);
  const sleeve = sleeves.find((row) => row.id === sleeveId);
  if (!sleeve) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
  return sleeve;
}

export async function deleteStatementStrategy(
  actorUserId: string,
  sleeveId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<void> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  await withHouseholdLedgerWrite(scope, async (db) => {
    const deleted = await db
      .delete(statementSleeves)
      .where(
        and(
          eq(statementSleeves.id, sleeveId),
          eq(statementSleeves.userId, userId),
        ),
      )
      .returning({ id: statementSleeves.id });
    if (deleted.length === 0) {
      throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    }
  });
}

export async function deleteStatementFund(
  actorUserId: string,
  holdingId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<void> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  await withHouseholdLedgerWrite(scope, async (db) => {
    const [holding] = await db
      .select({
        id: holdings.id,
        symbol: holdings.symbol,
        accountId: holdings.accountId,
      })
      .from(holdings)
      .where(and(eq(holdings.id, holdingId), eq(holdings.userId, userId)))
      .limit(1);
    if (!holding) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    const [instrument] = await db
      .select({ quoteMode: userInstruments.quoteMode })
      .from(userInstruments)
      .where(
        and(
          eq(userInstruments.userId, userId),
          eq(userInstruments.symbol, holding.symbol),
        ),
      )
      .limit(1);
    if (instrument?.quoteMode !== "statement") {
      throw new DomainError("NOT_A_STATEMENT_FUND", { httpStatus: 409 });
    }
    await deletePositionTransactions(
      db,
      userId,
      holding.accountId,
      holding.symbol,
    );
    await rebuildHoldingForSymbol(
      db,
      userId,
      holding.accountId,
      holding.symbol,
    );
    const [remaining] = await db
      .select({ id: holdings.id })
      .from(holdings)
      .where(
        and(
          eq(holdings.userId, userId),
          sql`upper(${holdings.symbol}) = upper(${holding.symbol})`,
        ),
      )
      .limit(1);
    if (!remaining) {
      await db
        .update(userInstruments)
        .set({ quoteMode: "market", updatedAt: new Date() })
        .where(
          and(
            eq(userInstruments.userId, userId),
            eq(userInstruments.symbol, holding.symbol),
          ),
        );
    }
  });
}

export async function updateStatementFund(
  actorUserId: string,
  holdingId: string,
  patch: StatementFundPatch,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ holdingId: string }> {
  assertAsOf(patch.asOf);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const [preRead] = await withHouseholdLedgerDb(scope, (db) =>
    db
      .select({ currency: holdings.currency })
      .from(holdings)
      .where(and(eq(holdings.id, holdingId), eq(holdings.userId, userId)))
      .limit(1),
  );
  if (!preRead) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
  const fx = await loadFxContextForFundWrite(userId, [preRead.currency]);

  let bookedSymbol: string | null = null;
  await withHouseholdLedgerWrite(scope, async (db) => {
    const [holding] = await db
      .select({
        id: holdings.id,
        symbol: holdings.symbol,
        name: holdings.name,
        accountId: holdings.accountId,
        currency: holdings.currency,
        quantity: holdings.quantity,
      })
      .from(holdings)
      .where(and(eq(holdings.id, holdingId), eq(holdings.userId, userId)))
      .limit(1);
    if (!holding) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    bookedSymbol = holding.symbol;
    const [instrument] = await db
      .select({ quoteMode: userInstruments.quoteMode })
      .from(userInstruments)
      .where(
        and(
          eq(userInstruments.userId, userId),
          eq(userInstruments.symbol, holding.symbol),
        ),
      )
      .limit(1);
    if (instrument?.quoteMode !== "statement") {
      throw new DomainError("NOT_A_STATEMENT_FUND", { httpStatus: 409 });
    }
    const name = patch.name?.trim() || holding.name || holding.symbol;
    if (patch.name) {
      await db
        .update(userInstruments)
        .set({ name, updatedAt: new Date() })
        .where(
          and(
            eq(userInstruments.userId, userId),
            eq(userInstruments.symbol, holding.symbol),
          ),
        );
      await db
        .update(holdings)
        .set({ name, updatedAt: new Date() })
        .where(
          and(
            eq(holdings.userId, userId),
            sql`upper(${holdings.symbol}) = upper(${holding.symbol})`,
          ),
        );
    }
    const currency = String(holding.currency ?? "EUR").toUpperCase();
    const nextQuantity = patch.quantity ?? num(holding.quantity) ?? 0;
    if (
      patch.quantity != null ||
      (patch.costPerShare != null && patch.costPerShare > 0)
    ) {
      await bookQuantityDelta(db, userId, {
        accountId: holding.accountId,
        symbol: holding.symbol,
        name,
        currency,
        asOf: patch.asOf,
        nextQuantity,
        price: patch.nav,
        overrideUnitCost: patch.costPerShare,
      });
    }
    await stampFundHolding(
      db,
      userId,
      holding.accountId,
      holding.symbol,
      patch.nav,
      currency,
      patch.asOf,
      fx,
    );
  });
  if (bookedSymbol) {
    scheduleXbtLiveMarkRefresh(userId, [bookedSymbol], "transaction_update");
  }
  return { holdingId };
}
