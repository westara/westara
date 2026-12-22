import "server-only";

import { and, eq } from "drizzle-orm";
import { getFxRatesToBase } from "@/lib/captain/fx/fx-service";
import { amountInBaseCurrency } from "@/lib/captain/fx/fx-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import { DEFAULT_CAPTAIN_TIMEZONE } from "@/lib/captain/profile/timezone-shared";
import {
  buildStatementLines,
  normalizeStatementCadence,
  type StatementAllocationPart,
  type StatementLine,
  type StatementMarkPoint,
  type StatementMix,
  type StatementSleeveHistoryInput,
  type StatementSleeveView,
  statementMarkIsStale,
  statementMarksNewestFirst,
  statementTodayIso,
  strategyAllocationParts,
} from "@/lib/captain/statements/statement-shared";
import {
  accounts,
  holdings,
  statementMarks,
  statementSleeves,
  userInstruments,
} from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type { StatementSleeveView };

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function listStatementSleeves(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<StatementSleeveView[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  const profile = await getCaptainProfile(actorUserId);
  const base = profile.baseCurrency;
  const today = statementTodayIso();

  const loaded = await withHouseholdLedgerDb(scope, async (db) => {
    const sleeves = await db
      .select({
        id: statementSleeves.id,
        accountId: statementSleeves.accountId,
        accountName: accounts.name,
        label: statementSleeves.label,
        externalRef: statementSleeves.externalRef,
        riskLabel: statementSleeves.riskLabel,
        managerLabel: statementSleeves.managerLabel,
        currency: statementSleeves.currency,
        costBasisNative: statementSleeves.costBasisNative,
        equityPct: statementSleeves.equityPct,
        bondPct: statementSleeves.bondPct,
        otherPct: statementSleeves.otherPct,
        notes: statementSleeves.notes,
        includeInTotal: statementSleeves.includeInTotal,
        cadence: statementSleeves.cadence,
      })
      .from(statementSleeves)
      .innerJoin(accounts, eq(accounts.id, statementSleeves.accountId))
      .where(
        ledgerUserIdPredicate(statementSleeves.userId, scope.filterUserIds),
      );
    const marks = await db
      .select({
        sleeveId: statementMarks.sleeveId,
        valueNative: statementMarks.valueNative,
        asOf: statementMarks.asOf,
      })
      .from(statementMarks)
      .where(ledgerUserIdPredicate(statementMarks.userId, scope.filterUserIds));
    return { sleeves, marks };
  });

  const history = new Map<string, StatementMarkPoint[]>();
  for (const mark of loaded.marks) {
    const valueNative = num(mark.valueNative);
    if (valueNative == null) continue;
    const rows = history.get(mark.sleeveId) ?? [];
    rows.push({ valueNative, asOf: mark.asOf });
    history.set(mark.sleeveId, rows);
  }

  const currencies = new Set<string>([base]);
  for (const sleeve of loaded.sleeves) {
    currencies.add(String(sleeve.currency ?? base).toUpperCase());
  }
  const rates = await getFxRatesToBase([...currencies], base);

  const views: StatementSleeveView[] = [];
  for (const sleeve of loaded.sleeves) {
    const marks = statementMarksNewestFirst(history.get(sleeve.id) ?? []);
    const mark = marks[0];
    if (!mark) continue;
    const previous = marks[1] ?? null;
    const currency = String(sleeve.currency ?? base).toUpperCase();
    const valueBase = amountInBaseCurrency(
      mark.valueNative,
      currency,
      base,
      rates,
    );
    const previousValueBase = previous
      ? amountInBaseCurrency(previous.valueNative, currency, base, rates)
      : null;
    const costNative = num(sleeve.costBasisNative);
    const costBase =
      costNative == null
        ? null
        : amountInBaseCurrency(costNative, currency, base, rates);
    const cadence = normalizeStatementCadence(sleeve.cadence);
    views.push({
      id: sleeve.id,
      accountId: sleeve.accountId,
      accountName: sleeve.accountName,
      label: sleeve.label,
      externalRef: sleeve.externalRef,
      riskLabel: sleeve.riskLabel,
      managerLabel: sleeve.managerLabel,
      currency,
      valueNative: mark.valueNative,
      valueBase,
      costBasisNative: costNative,
      costBasisBase: costBase,
      asOf: mark.asOf,
      cadence,
      equityPct: num(sleeve.equityPct),
      bondPct: num(sleeve.bondPct),
      otherPct: num(sleeve.otherPct),
      includeInTotal: sleeve.includeInTotal,
      stale: statementMarkIsStale({ asOf: mark.asOf, cadence, today }),
      fxMissing: valueBase == null,
      notes: sleeve.notes,
      previousValueNative: previous?.valueNative ?? null,
      previousValueBase,
      previousAsOf: previous?.asOf ?? null,
      marks,
    });
  }
  views.sort((a, b) => a.label.localeCompare(b.label));
  return views;
}

/**
 * Base-currency mark timelines for all included strategy sleeves in scope.
 * Used to reconcile historical Bridge wealth snapshots against backdated marks.
 */
export async function loadStatementSleeveTapeHistory(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<StatementSleeveHistoryInput[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];

  const loaded = await withHouseholdLedgerDb(scope, async (db) => {
    const sleeves = await db
      .select({
        id: statementSleeves.id,
        currency: statementSleeves.currency,
        includeInTotal: statementSleeves.includeInTotal,
        createdAt: statementSleeves.createdAt,
      })
      .from(statementSleeves)
      .where(
        ledgerUserIdPredicate(statementSleeves.userId, scope.filterUserIds),
      );
    if (sleeves.length === 0) return { sleeves, marks: [] };
    const marks = await db
      .select({
        sleeveId: statementMarks.sleeveId,
        valueNative: statementMarks.valueNative,
        asOf: statementMarks.asOf,
      })
      .from(statementMarks)
      .where(ledgerUserIdPredicate(statementMarks.userId, scope.filterUserIds));
    return { sleeves, marks };
  });

  const included = loaded.sleeves.filter((sleeve) => sleeve.includeInTotal);
  if (included.length === 0) return [];

  const profile = await getCaptainProfile(actorUserId);
  const base = profile.baseCurrency;
  const currencies = new Set<string>([base]);
  for (const sleeve of included) {
    currencies.add(String(sleeve.currency ?? base).toUpperCase());
  }
  const rates = await getFxRatesToBase([...currencies], base);

  const marksBySleeve = new Map<string, StatementMarkPoint[]>();
  for (const mark of loaded.marks) {
    const valueNative = num(mark.valueNative);
    if (valueNative == null) continue;
    const list = marksBySleeve.get(mark.sleeveId) ?? [];
    list.push({ asOf: String(mark.asOf), valueNative });
    marksBySleeve.set(mark.sleeveId, list);
  }

  const berlinDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: DEFAULT_CAPTAIN_TIMEZONE,
  });

  const result: StatementSleeveHistoryInput[] = [];
  for (const sleeve of included) {
    const rawMarks = marksBySleeve.get(sleeve.id);
    if (!rawMarks || rawMarks.length === 0) continue;
    const currency = String(sleeve.currency ?? base).toUpperCase();
    const converted: Array<{ asOf: string; valueBase: number }> = [];
    for (const mark of rawMarks) {
      const valueBase = amountInBaseCurrency(
        mark.valueNative,
        currency,
        base,
        rates,
      );
      if (valueBase == null) continue;
      converted.push({ asOf: mark.asOf, valueBase });
    }
    if (converted.length === 0) continue;
    const createdAtDate =
      sleeve.createdAt instanceof Date
        ? berlinDate.format(sleeve.createdAt)
        : String(sleeve.createdAt).slice(0, 10);
    result.push({ createdAtDate, marks: converted });
  }
  return result;
}

export type StatementSleeveTotalInput = {
  accountId: string;
  currency: string;
  includeInTotal: boolean;
  valueNative: number | null;
  costBasisNative?: number | null;
};

/**
 * Latest sleeve mark per sleeve, still in native currency.
 * FX stays with the caller so a tenant transaction can commit first.
 */
export async function loadStatementSleeveTotalInputs(
  db: CaptainDb,
  userIds: readonly string[],
): Promise<StatementSleeveTotalInput[]> {
  if (userIds.length === 0) return [];
  const sleeves = await db
    .select({
      id: statementSleeves.id,
      accountId: statementSleeves.accountId,
      currency: statementSleeves.currency,
      costBasisNative: statementSleeves.costBasisNative,
      includeInTotal: statementSleeves.includeInTotal,
    })
    .from(statementSleeves)
    .where(ledgerUserIdPredicate(statementSleeves.userId, userIds));
  const marks = await db
    .select({
      sleeveId: statementMarks.sleeveId,
      valueNative: statementMarks.valueNative,
      asOf: statementMarks.asOf,
    })
    .from(statementMarks)
    .where(ledgerUserIdPredicate(statementMarks.userId, userIds));
  const latest = new Map<string, { valueNative: number; asOf: string }>();
  for (const mark of marks) {
    const valueNative = num(mark.valueNative);
    if (valueNative == null) continue;
    const current = latest.get(mark.sleeveId);
    if (!current || mark.asOf > current.asOf) {
      latest.set(mark.sleeveId, { valueNative, asOf: mark.asOf });
    }
  }
  return sleeves.map((sleeve) => ({
    accountId: sleeve.accountId,
    currency: sleeve.currency,
    includeInTotal: sleeve.includeInTotal,
    valueNative: latest.get(sleeve.id)?.valueNative ?? null,
    costBasisNative: num(sleeve.costBasisNative),
  }));
}

/** Snapshot totals for included strategy sleeves in portfolio base currency. */
export function statementSleeveSnapshotTotals(
  sleeves: readonly StatementSleeveTotalInput[],
  baseCurrency: string,
  rates: ReadonlyMap<string, number>,
): { valueBase: number; costBase: number; count: number } {
  let valueBase = 0;
  let costBase = 0;
  let count = 0;
  for (const sleeve of sleeves) {
    if (!sleeve.includeInTotal || sleeve.valueNative == null) continue;
    const currency = String(sleeve.currency ?? baseCurrency);
    const value = amountInBaseCurrency(
      sleeve.valueNative,
      currency,
      baseCurrency,
      rates,
    );
    if (value == null || !(value > 0)) continue;
    valueBase += value;
    count += 1;
    if (sleeve.costBasisNative != null && sleeve.costBasisNative > 0) {
      const cost = amountInBaseCurrency(
        sleeve.costBasisNative,
        currency,
        baseCurrency,
        rates,
      );
      if (cost != null && cost > 0) costBase += cost;
    }
  }
  return { valueBase, costBase, count };
}

/** Depot Wert: included strategy marks in base, keyed by account. */
export function statementSleeveTotalsByAccount(
  sleeves: readonly StatementSleeveTotalInput[],
  baseCurrency: string,
  rates: ReadonlyMap<string, number>,
): Map<string, { value: number; count: number }> {
  const totals = new Map<string, { value: number; count: number }>();
  for (const sleeve of sleeves) {
    if (!sleeve.includeInTotal || sleeve.valueNative == null) continue;
    const value = amountInBaseCurrency(
      sleeve.valueNative,
      String(sleeve.currency ?? baseCurrency),
      baseCurrency,
      rates,
    );
    if (value == null || !(value > 0)) continue;
    const current = totals.get(sleeve.accountId) ?? { value: 0, count: 0 };
    current.value += value;
    current.count += 1;
    totals.set(sleeve.accountId, current);
  }
  return totals;
}

export function statementSleeveWealth(views: readonly StatementSleeveView[]): {
  net: number;
  parts: StatementAllocationPart[];
  count: number;
} {
  let net = 0;
  const parts: StatementAllocationPart[] = [];
  let count = 0;
  for (const view of views) {
    if (!view.includeInTotal || view.fxMissing || view.valueBase == null) {
      continue;
    }
    if (!(view.valueBase > 0)) continue;
    count += 1;
    net += view.valueBase;
    const mix: StatementMix | null =
      view.equityPct != null && view.bondPct != null && view.otherPct != null
        ? {
            equityPct: view.equityPct,
            bondPct: view.bondPct,
            otherPct: view.otherPct,
          }
        : null;
    parts.push(...strategyAllocationParts({ value: view.valueBase, mix }));
  }
  return { net, parts, count };
}

/** Funds and sleeves as one line list for Finanzwerte and the depot hub. */
export async function listStatementLines(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
  sleeves?: readonly StatementSleeveView[],
): Promise<StatementLine[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  const [loadedSleeves, profile, funds] = await Promise.all([
    sleeves
      ? Promise.resolve(sleeves)
      : listStatementSleeves(actorUserId, personFilter),
    getCaptainProfile(actorUserId),
    withHouseholdLedgerDb(scope, async (db) => {
      return db
        .select({
          id: holdings.id,
          accountId: holdings.accountId,
          accountName: accounts.name,
          name: holdings.name,
          symbol: holdings.symbol,
          quantity: holdings.quantity,
          marketValue: holdings.marketValue,
          lastPriceNative: holdings.lastPriceNative,
          currency: holdings.currency,
          statementAsOf: holdings.statementAsOf,
          avgCost: holdings.avgCost,
          isin: userInstruments.isin,
          wkn: userInstruments.wkn,
        })
        .from(holdings)
        .innerJoin(accounts, eq(accounts.id, holdings.accountId))
        .innerJoin(
          userInstruments,
          and(
            eq(userInstruments.userId, holdings.userId),
            eq(userInstruments.symbol, holdings.symbol),
          ),
        )
        .where(
          and(
            ledgerUserIdPredicate(holdings.userId, scope.filterUserIds),
            eq(userInstruments.quoteMode, "statement"),
          ),
        );
    }),
  ]);
  const base = profile.baseCurrency;
  const fundCurrencies = new Set<string>([base]);
  for (const row of funds) {
    fundCurrencies.add(String(row.currency ?? base).toUpperCase());
  }
  const rates =
    funds.length > 0
      ? await getFxRatesToBase([...fundCurrencies], base)
      : new Map<string, number>();

  return buildStatementLines({
    sleeves: loadedSleeves,
    funds: funds.map((row) => {
      const quantity = num(row.quantity);
      const lastPriceNative = num(row.lastPriceNative);
      const currency = String(row.currency ?? base)
        .trim()
        .toUpperCase();
      const valueNative =
        quantity != null &&
        lastPriceNative != null &&
        quantity > 0 &&
        lastPriceNative > 0
          ? quantity * lastPriceNative
          : null;
      const storedBase = num(row.marketValue);
      const liveBase =
        valueNative != null
          ? amountInBaseCurrency(valueNative, currency, base, rates)
          : currency === base
            ? storedBase
            : null;
      return {
        id: row.id,
        accountId: row.accountId,
        accountName: row.accountName,
        name: row.name,
        symbol: row.symbol,
        instrumentIsin: row.isin,
        instrumentWkn: row.wkn,
        marketValue: liveBase,
        marketValueNative: valueNative,
        currency,
        statementAsOf: row.statementAsOf,
        quantity,
        lastPriceNative,
        avgCost: num(row.avgCost),
      };
    }),
  });
}
