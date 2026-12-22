/**
 * Statement books: a fund the captain prices from a report, or a managed
 * strategy with no positions behind it. Pure. No database.
 */

import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";
import {
  parseOptionalIsin,
  parseOptionalWkn,
} from "@/lib/captain/pricing/instrument-identity-shared";

export const STATEMENT_CADENCES = [
  "monthly",
  "quarterly",
  "yearly",
  "none",
] as const;

export type StatementCadence = (typeof STATEMENT_CADENCES)[number];

export type StatementQuoteMode = "market" | "statement";

/** Base-currency mark timeline for one included strategy sleeve on the wealth tape. */
export type StatementSleeveHistoryInput = {
  /** Civil YYYY-MM-DD date (Europe/Berlin) the sleeve was created. */
  createdAtDate: string;
  /** Report marks in portfolio base currency. */
  marks: readonly { asOf: string; valueBase: number }[];
};

/** Days after the report date before the row asks for a newer letter. */
const STALE_AFTER_DAYS: Record<StatementCadence, number | null> = {
  monthly: 40,
  quarterly: 100,
  yearly: 400,
  none: null,
};

const MIX_SUM_TOLERANCE = 0.5;

/**
 * Sum of statement lines in portfolio base.
 * `complete` is null when any line still has no finite base amount, so a
 * missing FX rate is not shown as zero. `known` is the finite lines only.
 */
export function statementBaseTotals(
  lines: readonly { valueBase: number | null | undefined }[],
): { complete: number | null; known: number } {
  let known = 0;
  let missing = false;
  for (const line of lines) {
    const value = line.valueBase;
    if (typeof value === "number" && Number.isFinite(value)) {
      known += value;
    } else {
      missing = true;
    }
  }
  return { complete: missing ? null : known, known };
}

export type StatementMix = {
  equityPct: number;
  bondPct: number;
  otherPct: number;
};

export type StatementSleeveView = {
  id: string;
  accountId: string;
  accountName: string;
  label: string;
  externalRef: string | null;
  riskLabel: string | null;
  managerLabel: string | null;
  currency: string;
  valueNative: number;
  valueBase: number | null;
  costBasisNative: number | null;
  costBasisBase: number | null;
  asOf: string;
  cadence: StatementCadence;
  equityPct: number | null;
  bondPct: number | null;
  otherPct: number | null;
  includeInTotal: boolean;
  stale: boolean;
  fxMissing: boolean;
  notes: string | null;
  /** The stand before the latest letter. Null on the first mark. */
  previousValueNative: number | null;
  previousValueBase: number | null;
  previousAsOf: string | null;
  /** Newest first, including the live stand. Capped by the query. */
  marks: StatementMarkPoint[];
};

export type StatementAllocationPart = {
  key: "equity" | "bond" | "other" | "fund" | "managed";
  value: number;
};

/**
 * Unit cost for the one opening balance of a report fund.
 * New shares use the price just typed. Fewer shares keep the same unit cost.
 */
export function statementOpeningUnitPrice(input: {
  currentQuantity: number;
  nextQuantity: number;
  averageCost: number | null;
  tradePrice: number;
}): number {
  const { currentQuantity, nextQuantity, averageCost, tradePrice } = input;
  if (!(nextQuantity > 0)) return tradePrice;
  if (!(currentQuantity > 0) || averageCost == null || !(averageCost > 0)) {
    return tradePrice;
  }
  let costTotal = averageCost * currentQuantity;
  const delta = nextQuantity - currentQuantity;
  if (delta > 0) costTotal += delta * tradePrice;
  else costTotal *= nextQuantity / currentQuantity;
  return costTotal / nextQuantity;
}

/** A backward date replaces the opened report so the later date does not stay on screen. */
export function statementReportDateReplacesCurrent(
  previousAsOf: string | null | undefined,
  nextAsOf: string,
): boolean {
  return previousAsOf != null && nextAsOf < previousAsOf;
}

export function isStatementQuoteMode(
  quoteMode: string | null | undefined,
): boolean {
  return quoteMode === "statement";
}

export function normalizeStatementCadence(
  value: string | null | undefined,
): StatementCadence {
  const cadence = value?.trim().toLowerCase() ?? "";
  if (
    cadence === "monthly" ||
    cadence === "quarterly" ||
    cadence === "yearly" ||
    cadence === "none"
  ) {
    return cadence;
  }
  return "monthly";
}

/** Book symbol: WKN when the letter has one, otherwise the ISIN. */
export function statementBookSymbol(input: {
  isin?: string | null;
  wkn?: string | null;
}): string | null {
  const wkn = parseOptionalWkn(input.wkn);
  if (wkn) return wkn;
  return parseOptionalIsin(input.isin);
}

export function parseStatementDecimal(
  value: string | number | null | undefined,
): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  const normalized = trimmed.replace(/\s/g, "").replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * All three empty means the letter has no mix. Any filled field requires
 * the three to add up to 100.
 */
export function parseStatementMix(input: {
  equityPct?: number | null;
  bondPct?: number | null;
  otherPct?: number | null;
}): { ok: true; mix: StatementMix | null } | { ok: false } {
  const values = [input.equityPct, input.bondPct, input.otherPct];
  const present = values.filter((value) => value != null);
  if (present.length === 0) return { ok: true, mix: null };
  if (present.length !== 3) return { ok: false };
  const equityPct = input.equityPct ?? 0;
  const bondPct = input.bondPct ?? 0;
  const otherPct = input.otherPct ?? 0;
  const parts = [equityPct, bondPct, otherPct];
  if (parts.some((part) => part < 0 || part > 100 || !Number.isFinite(part))) {
    return { ok: false };
  }
  const sum = equityPct + bondPct + otherPct;
  if (Math.abs(sum - 100) > MIX_SUM_TOLERANCE) return { ok: false };
  return { ok: true, mix: { equityPct, bondPct, otherPct } };
}

export function statementAgeDays(asOf: string, today: string): number | null {
  const from = Date.parse(`${asOf}T00:00:00Z`);
  const to = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return Math.round((to - from) / 86_400_000);
}

export function statementMarkIsStale(input: {
  asOf: string;
  cadence: StatementCadence;
  today: string;
}): boolean {
  const limit = STALE_AFTER_DAYS[input.cadence];
  if (limit == null) return false;
  const age = statementAgeDays(input.asOf, input.today);
  if (age == null) return false;
  return age > limit;
}

export function statementUnrealized(
  value: number | null | undefined,
  cost: number | null | undefined,
): { pnl: number; pct: number | null } | null {
  if (value == null || cost == null) return null;
  if (!Number.isFinite(value) || !Number.isFinite(cost) || !(cost > 0)) {
    return null;
  }
  const pnl = value - cost;
  return { pnl, pct: (pnl / cost) * 100 };
}

/** Quoted book for Tag. Statement rows stay in wealth and leave the day. */
export function quotedBookValue(
  rows: readonly {
    quoteMode?: string | null;
    marketValue?: number | null;
  }[],
  totalAum: number,
): number {
  let statement = 0;
  for (const row of rows) {
    if (!isStatementQuoteMode(row.quoteMode)) continue;
    const value = row.marketValue ?? 0;
    if (value > 0) statement += value;
  }
  return Math.max(0, totalAum - statement);
}

export function statementFundValue(
  rows: readonly {
    quoteMode?: string | null;
    marketValue?: number | null;
  }[],
): number {
  let statement = 0;
  for (const row of rows) {
    if (!isStatementQuoteMode(row.quoteMode)) continue;
    const value = row.marketValue ?? 0;
    if (value > 0) statement += value;
  }
  return statement;
}

/** Klassen parts for one strategy. A mix splits; otherwise one Verwaltet slice. */
export function strategyAllocationParts(input: {
  value: number;
  mix: StatementMix | null;
}): StatementAllocationPart[] {
  if (!(input.value > 0)) return [];
  if (!input.mix) return [{ key: "managed", value: input.value }];
  const parts: StatementAllocationPart[] = [
    { key: "equity", value: (input.value * input.mix.equityPct) / 100 },
    { key: "bond", value: (input.value * input.mix.bondPct) / 100 },
    { key: "other", value: (input.value * input.mix.otherPct) / 100 },
  ];
  return parts.filter((part) => part.value > 0);
}

export function mergeAllocationParts<
  T extends { key: string; value: number; pct: number },
>(
  slices: readonly T[],
  parts: readonly { key: string; value: number }[],
  total: number,
  create: (part: { key: string; value: number }) => T,
): T[] {
  const byKey = new Map<string, T>();
  for (const slice of slices) {
    byKey.set(slice.key, { ...slice });
  }
  for (const part of parts) {
    if (!(part.value > 0)) continue;
    const existing = byKey.get(part.key);
    if (existing) {
      existing.value += part.value;
      continue;
    }
    byKey.set(part.key, create(part));
  }
  return [...byKey.values()].map((slice) => ({
    ...slice,
    pct: total > 0 ? (slice.value / total) * 100 : 0,
  }));
}

export type StatementMarkPoint = {
  asOf: string;
  valueNative: number;
};

export type StatementMarkWithDelta = StatementMarkPoint & {
  change: { amount: number; pct: number | null } | null;
};

/** One report line, whether it is stored as a fund holding or a sleeve. */
export type StatementLine = {
  id: string;
  kind: "fund" | "sleeve";
  accountId: string;
  accountName: string;
  name: string;
  kennung: string | null;
  /** Portfolio base. Null when the rate is missing — do not substitute native. */
  valueBase: number | null;
  valueNative: number;
  currency: string;
  asOf: string | null;
  previousValueBase: number | null;
  stale: boolean;
  externalRef: string | null;
  cadence: StatementCadence | null;
  managerLabel: string | null;
  riskLabel: string | null;
  notes: string | null;
  costBasisNative: number | null;
  equityPct: number | null;
  bondPct: number | null;
  otherPct: number | null;
  marks: StatementMarkPoint[];
  quantity: number | null;
  nav: number | null;
  isin: string | null;
  wkn: string | null;
};

export type StatementFundLineInput = {
  id: string;
  accountId: string;
  accountName: string;
  name?: string | null;
  symbol: string;
  instrumentIsin?: string | null;
  instrumentWkn?: string | null;
  marketValue?: number | null;
  marketValueNative?: number | null;
  currency?: string | null;
  statementAsOf?: string | null;
  quantity?: number | null;
  lastPriceNative?: number | null;
  avgCost?: number | null;
};

const MARK_HISTORY_CAP = 60;

export function statementTodayIso(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** Last calendar day of the month before `today` (`YYYY-MM-DD`). */
export function previousMonthEndIso(today: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!match) return today;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const end = new Date(Date.UTC(year, month - 1, 0));
  return end.toISOString().slice(0, 10);
}

export function statementValueChange(
  current: number | null | undefined,
  previous: number | null | undefined,
): { amount: number; pct: number | null } | null {
  if (current == null || previous == null) return null;
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null;
  const amount = current - previous;
  const pct = previous !== 0 ? (amount / Math.abs(previous)) * 100 : null;
  return { amount, pct };
}

/** Newest first. Keep up to 5 years of monthly reports for the sheet. */
export function statementMarksNewestFirst(
  marks: readonly StatementMarkPoint[],
): StatementMarkPoint[] {
  return [...marks]
    .filter((mark) => Number.isFinite(mark.valueNative) && mark.asOf)
    .sort((a, b) => (a.asOf < b.asOf ? 1 : a.asOf > b.asOf ? -1 : 0))
    .slice(0, MARK_HISTORY_CAP);
}

/** Pair each report (newest first) with its change vs the prior report. */
export function statementMarksWithDeltas(
  marks: readonly StatementMarkPoint[],
): StatementMarkWithDelta[] {
  const ordered = statementMarksNewestFirst(marks);
  return ordered.map((mark, index) => {
    const prior = ordered[index + 1];
    return {
      ...mark,
      change: prior
        ? statementValueChange(mark.valueNative, prior.valueNative)
        : null,
    };
  });
}

export function statementStandSummary(
  lines: readonly { asOf: string | null }[],
): { kind: "date"; asOf: string } | { kind: "many"; count: number } | null {
  const dated = lines.filter((line) => line.asOf);
  if (dated.length === 0) return null;
  const first = dated[0]?.asOf;
  if (
    dated.length === lines.length &&
    first &&
    dated.every((line) => line.asOf === first)
  ) {
    return { kind: "date", asOf: first };
  }
  return { kind: "many", count: lines.length };
}

export function statementLineFromFund(
  row: StatementFundLineInput,
  today = statementTodayIso(),
): StatementLine {
  const isin = row.instrumentIsin?.trim() || null;
  const wkn = row.instrumentWkn?.trim() || null;
  const kennung = isin || wkn || null;
  const quantity = row.quantity ?? null;
  const nav = row.lastPriceNative ?? null;
  const nativeFromShares =
    quantity != null && nav != null && quantity > 0 && nav > 0
      ? quantity * nav
      : null;
  const valueNative = nativeFromShares ?? row.marketValueNative ?? 0;
  const valueBase =
    row.marketValue != null && Number.isFinite(row.marketValue)
      ? row.marketValue
      : null;
  const asOf = row.statementAsOf ?? null;
  return {
    id: row.id,
    kind: "fund",
    accountId: row.accountId,
    accountName: row.accountName,
    name: row.name?.trim() || kennung || row.symbol,
    kennung,
    valueBase,
    valueNative,
    currency: (row.currency ?? "EUR").trim().toUpperCase() || "EUR",
    asOf,
    previousValueBase: null,
    stale: asOf
      ? statementMarkIsStale({ asOf, cadence: "monthly", today })
      : false,
    externalRef: null,
    cadence: null,
    managerLabel: null,
    riskLabel: null,
    notes: null,
    costBasisNative:
      row.avgCost != null && quantity != null && quantity > 0
        ? row.avgCost * quantity
        : null,
    equityPct: null,
    bondPct: null,
    otherPct: null,
    marks: [],
    quantity,
    nav,
    isin,
    wkn,
  };
}

export function statementLineFromSleeve(
  sleeve: StatementSleeveView,
  today = statementTodayIso(),
): StatementLine {
  const kennung = sleeve.externalRef?.trim() || null;
  return {
    id: sleeve.id,
    kind: "sleeve",
    accountId: sleeve.accountId,
    accountName: sleeve.accountName,
    name: sleeve.label,
    kennung,
    valueBase: sleeve.valueBase,
    valueNative: sleeve.valueNative,
    currency: sleeve.currency,
    asOf: sleeve.asOf,
    previousValueBase: sleeve.previousValueBase ?? null,
    stale:
      sleeve.stale ||
      statementMarkIsStale({
        asOf: sleeve.asOf,
        cadence: sleeve.cadence,
        today,
      }),
    externalRef: sleeve.externalRef,
    cadence: sleeve.cadence,
    managerLabel: sleeve.managerLabel,
    riskLabel: sleeve.riskLabel,
    notes: sleeve.notes,
    costBasisNative: sleeve.costBasisNative,
    equityPct: sleeve.equityPct,
    bondPct: sleeve.bondPct,
    otherPct: sleeve.otherPct,
    marks: statementMarksNewestFirst(sleeve.marks ?? []),
    quantity: null,
    nav: null,
    isin: null,
    wkn: null,
  };
}

export function buildStatementLines(input: {
  funds: readonly StatementFundLineInput[];
  sleeves: readonly StatementSleeveView[];
  today?: string;
}): StatementLine[] {
  const today = input.today ?? statementTodayIso();
  const lines = [
    ...input.sleeves
      .filter((sleeve) => sleeve.includeInTotal)
      .map((sleeve) => statementLineFromSleeve(sleeve, today)),
    ...input.funds.map((fund) => statementLineFromFund(fund, today)),
  ];
  lines.sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );
  return lines;
}

export function filterStatementLines(
  lines: readonly StatementLine[],
  input: { accountIds?: readonly string[]; search?: string },
): StatementLine[] {
  const accountIds = input.accountIds?.filter(Boolean) ?? [];
  const accountSet = accountIds.length > 0 ? new Set(accountIds) : null;
  const search = foldEuropeanLetters(input.search?.trim() ?? "");
  return lines.filter((line) => {
    if (accountSet && !accountSet.has(line.accountId)) return false;
    if (!search) return true;
    const haystack = foldEuropeanLetters(
      [line.name, line.kennung, line.accountName, line.managerLabel, line.notes]
        .filter(Boolean)
        .join(" "),
    );
    return haystack.includes(search);
  });
}

/** Shares plus an ISIN or WKN are a fund line. A bare contract number is not. */
export function statementSharesAreFund(
  kennung: string | null | undefined,
  shares: number | null | undefined,
): boolean {
  if (shares == null || !(shares > 0)) return false;
  const parts = statementKennungParts(kennung);
  return Boolean(parts.isin || parts.wkn);
}

/**
 * Rücknahmepreis wins when the captain typed it. A typed Wert with an empty
 * price becomes Wert / shares. Otherwise keep the stored price.
 */
export function resolveStatementNav(input: {
  sharePrice: number | null;
  shareCount: number | null;
  amount: number;
  navTouched: boolean;
  valueTouched: boolean;
}): number | null {
  if (input.navTouched && input.sharePrice != null && input.sharePrice > 0) {
    return input.sharePrice;
  }
  if (
    input.valueTouched &&
    input.shareCount != null &&
    input.shareCount > 0 &&
    input.amount > 0
  ) {
    return input.amount / input.shareCount;
  }
  if (input.sharePrice != null && input.sharePrice > 0) return input.sharePrice;
  if (input.shareCount != null && input.shareCount > 0 && input.amount > 0) {
    return input.amount / input.shareCount;
  }
  return null;
}

/** ISIN, else a 6-character WKN, else neither. One Kennung field. */
export function statementKennungParts(kennung: string | null | undefined): {
  isin?: string;
  wkn?: string;
} {
  const trimmed = kennung?.trim().toUpperCase() ?? "";
  if (!trimmed) return {};
  if (/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(trimmed)) return { isin: trimmed };
  if (/^[A-Z0-9]{6}$/.test(trimmed)) return { wkn: trimmed };
  return {};
}

/** Report date may be today. One day ahead covers a timezone edge. */
export function statementAsOfAllowed(asOf: string, today: string): boolean {
  const age = statementAgeDays(asOf, today);
  return age != null && age >= -1 && age < 3650;
}
