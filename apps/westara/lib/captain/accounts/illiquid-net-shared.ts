import {
  isIlliquidAccountType,
  parseOptionalNonNegativeAmount,
} from "@/lib/captain/accounts/illiquid-shared";
import { illiquidModuleAllowsContribution } from "@/lib/captain/core/illiquid-preference-shared";
import {
  amountInBaseCurrency,
  portfolioCurrenciesDiffer,
} from "@/lib/captain/fx/fx-shared";

export type RemainingPrincipalCompose =
  | { kind: "unlinked"; amount: 0 }
  | { kind: "unknown" }
  | { kind: "known"; amount: number };

/**
 * Compose remaining at read time. Do not copy list Wert.
 * AIS loan: abs(statement closing); no statement → unknown; 0 is known (paid off).
 * Manual loan: typed remaining_principal; unset → unknown.
 * Unlinked → 0.
 */
export function composeRemainingPrincipal(input: {
  linked: boolean;
  loanSource?: "ais" | "manual" | null;
  statementClosingBalance?: number | string | null;
  remainingPrincipal?: number | string | null;
}): RemainingPrincipalCompose {
  if (!input.linked) return { kind: "unlinked", amount: 0 };

  if (input.loanSource === "ais") {
    if (
      input.statementClosingBalance == null ||
      input.statementClosingBalance === ""
    ) {
      return { kind: "unknown" };
    }
    const n = Number(input.statementClosingBalance);
    if (!Number.isFinite(n)) return { kind: "unknown" };
    return { kind: "known", amount: Math.abs(n) };
  }

  const typed = parseOptionalNonNegativeAmount(input.remainingPrincipal);
  if (typed == null) return { kind: "unknown" };
  return { kind: "known", amount: typed };
}

export type IlliquidNetSkipReason =
  | "module_off"
  | "inactive"
  | "unset_value"
  | "unknown_principal"
  | "include_off"
  | "zero_slice";

export type IlliquidNetEquityBase =
  | { contribute: false; reason: IlliquidNetSkipReason }
  | { contribute: true; net: number };

/**
 * Net equity in portfolio base. Callers convert native amounts with the same
 * live FX path other Overview natives use. Mixed ISO is allowed.
 */
export function illiquidNetEquityBase(input: {
  moduleEnabled: boolean;
  isActive: boolean;
  includeInTotal: boolean;
  yourValueBase: number | null;
  remaining: RemainingPrincipalCompose;
}): IlliquidNetEquityBase {
  if (!illiquidModuleAllowsContribution(input.moduleEnabled)) {
    return { contribute: false, reason: "module_off" };
  }
  if (!input.isActive) return { contribute: false, reason: "inactive" };
  if (input.yourValueBase == null || !Number.isFinite(input.yourValueBase)) {
    return { contribute: false, reason: "unset_value" };
  }
  if (input.remaining.kind === "unknown") {
    return { contribute: false, reason: "unknown_principal" };
  }
  if (!input.includeInTotal) {
    return { contribute: false, reason: "include_off" };
  }
  const remainingAmount =
    input.remaining.kind === "unlinked" ? 0 : input.remaining.amount;
  const net = input.yourValueBase - remainingAmount;
  if (input.yourValueBase === 0 && remainingAmount === 0) {
    return { contribute: false, reason: "zero_slice" };
  }
  return { contribute: true, net };
}

export type IlliquidListWhisperKind =
  | "after_loan"
  | "remaining_unknown"
  | "fx_missing"
  | "none";

export type IlliquidListValueState = {
  /** Your value when set; null → UI em dash. Never Istwerte. */
  display: number | null;
  whisper: IlliquidListWhisperKind;
  /** your value − remaining when remaining is known; else null. */
  net: number | null;
};

export function illiquidListValueState(input: {
  yourValue?: number | string | null;
  yourValueBase?: number | null;
  nativeCurrency?: string | null;
  baseCurrency?: string | null;
  linkedLoanAccountId?: string | null;
  loanSource?: "ais" | "manual" | null;
  loanNativeCurrency?: string | null;
  /** Loan balance exists in native units but no portfolio-base rate was found. */
  loanFxMissing?: boolean;
  statementClosingBalance?: number | string | null;
  remainingPrincipal?: number | string | null;
  remainingPrincipalBase?: number | null;
}): IlliquidListValueState {
  const display = parseOptionalNonNegativeAmount(input.yourValue);
  const yourBase = finiteAmount(input.yourValueBase);
  const homeFxMissing =
    display != null &&
    yourBase == null &&
    portfolioCurrenciesDiffer(input.nativeCurrency, input.baseCurrency);
  const remaining = composeRemainingPrincipal({
    linked: Boolean(input.linkedLoanAccountId),
    loanSource: input.loanSource,
    statementClosingBalance: input.statementClosingBalance,
    remainingPrincipal: input.remainingPrincipal,
  });
  if (homeFxMissing || input.loanFxMissing) {
    return { display, whisper: "fx_missing", net: null };
  }
  if (!input.linkedLoanAccountId) {
    return { display, whisper: "none", net: null };
  }
  const loanFxMissing =
    remaining.kind === "known" &&
    finiteAmount(input.remainingPrincipalBase) == null &&
    portfolioCurrenciesDiffer(input.loanNativeCurrency, input.baseCurrency);
  if (loanFxMissing) {
    return { display, whisper: "fx_missing", net: null };
  }
  if (remaining.kind === "unknown") {
    return { display, whisper: "remaining_unknown", net: null };
  }
  const typedBase =
    input.loanSource === "ais" ? null : input.remainingPrincipalBase;
  const remainingAmount =
    remaining.kind === "unlinked"
      ? 0
      : typedBase != null && Number.isFinite(typedBase)
        ? typedBase
        : remaining.amount;
  const netBase = yourBase ?? display;
  return {
    display,
    whisper: "after_loan",
    net: netBase == null ? null : netBase - remainingAmount,
  };
}

export type AccountsStripInventoryRow = {
  id: string;
  accountType: string;
  totalValue: number;
  isActive?: boolean;
  includeInTotal?: boolean;
  yourValue?: number | string | null;
  /** Portfolio-base your value when mixed ISO; strip/net prefer this. */
  yourValueBase?: number | null;
  nativeCurrency?: string | null;
  linkedLoanAccountId?: string | null;
  remainingPrincipal?: number | string | null;
  /** Typed Restschuld already converted to portfolio base. Manual loans only. */
  remainingPrincipalBase?: number | null;
  /**
   * AIS statement closing already converted to portfolio base.
   * Sign follows the statement. Net uses the absolute value.
   */
  loanClosingBase?: number | null;
  aisRemoteKind?: string | null;
};

export type IlliquidInventoryStripStats = {
  /** Included computable nets in portfolio base. 0 when none contribute. */
  includedNet: number;
  /** Rows that contribute to total wealth. */
  includedCount: number;
  /** Account ids behind `includedCount`, in ledger order. */
  includedIds: string[];
  /** Illiquid rows on the surface (include-off still counted). */
  assetCount: number;
};

function finiteAmount(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Manual loans subtract the portfolio-base typed column.
 * AIS loans subtract the statement. A stored `remaining_principal`, including 0,
 * must not replace a known statement. `loanClosingBase` is that statement in
 * portfolio base. A foreign loan with no converted figure is unknown — the
 * native amount is not the portfolio currency.
 */
function remainingForInventoryNet(
  remaining: RemainingPrincipalCompose,
  loan: AccountsStripInventoryRow | undefined,
  baseCurrency?: string | null,
): RemainingPrincipalCompose {
  if (remaining.kind !== "known") return remaining;
  const foreign = portfolioCurrenciesDiffer(loan?.nativeCurrency, baseCurrency);
  if (loan?.aisRemoteKind === "loan") {
    const statementBase = finiteAmount(loan.loanClosingBase);
    if (statementBase != null) {
      return { kind: "known", amount: Math.abs(statementBase) };
    }
    if (foreign) return { kind: "unknown" };
    return remaining;
  }
  const typedBase = finiteAmount(loan?.remainingPrincipalBase);
  if (typedBase != null) return { kind: "known", amount: typedBase };
  if (foreign) return { kind: "unknown" };
  return remaining;
}

function yourValueBaseForNet(
  row: AccountsStripInventoryRow,
  baseCurrency?: string | null,
): number | null {
  const converted = finiteAmount(row.yourValueBase);
  if (converted != null) return converted;
  if (portfolioCurrenciesDiffer(row.nativeCurrency, baseCurrency)) return null;
  return parseOptionalNonNegativeAmount(row.yourValue);
}

function loanByIdFromRows(
  rows: readonly AccountsStripInventoryRow[],
): Map<string, AccountsStripInventoryRow> {
  return new Map(rows.map((row) => [row.id, row]));
}

/**
 * A home that would be in the total, except a required FX rate is missing.
 * Inactive, opted-out, and unset homes are not this case — their loans stay
 * standalone. A missing quote is never treated as 1.
 */
export function illiquidHomeLeftOutForMissingFx(input: {
  moduleEnabled: boolean;
  isActive: boolean;
  includeInTotal: boolean;
  yourNative: number | null;
  yourCurrency?: string | null;
  yourValueBase: number | null;
  baseCurrency?: string | null;
  loanNativeCurrency?: string | null;
  /** Native remaining is a real number, including a paid-off zero. */
  remainingKnown: boolean;
  /** Portfolio-base remaining. Null when that conversion has no rate. */
  remainingBase: number | null;
}): boolean {
  if (!illiquidModuleAllowsContribution(input.moduleEnabled)) return false;
  if (!input.isActive || !input.includeInTotal) return false;
  const homeFxMissing =
    input.yourNative != null &&
    input.yourNative !== 0 &&
    input.yourValueBase == null &&
    portfolioCurrenciesDiffer(input.yourCurrency, input.baseCurrency);
  const loanFxMissing =
    input.remainingKnown &&
    input.remainingBase == null &&
    portfolioCurrenciesDiffer(input.loanNativeCurrency, input.baseCurrency);
  return homeFxMissing || loanFxMissing;
}

/** Home ids left out of wealth because an FX rate is missing. */
export function illiquidFxExcludedHomeIds(input: {
  rows: readonly AccountsStripInventoryRow[];
  loanRows?: readonly AccountsStripInventoryRow[];
  moduleEnabled: boolean;
  baseCurrency?: string | null;
  statementClosingByAccountId?: Readonly<
    Record<string, number | string | null>
  >;
}): string[] {
  const loanById = loanByIdFromRows(input.loanRows ?? input.rows);
  const ids: string[] = [];
  for (const row of input.rows) {
    if (!isIlliquidAccountType(row.accountType)) continue;
    const loan = row.linkedLoanAccountId
      ? loanById.get(row.linkedLoanAccountId)
      : undefined;
    const remaining = composeRemainingPrincipal({
      linked: Boolean(row.linkedLoanAccountId),
      loanSource:
        loan?.aisRemoteKind === "loan" ? "ais" : loan ? "manual" : null,
      statementClosingBalance: row.linkedLoanAccountId
        ? (input.statementClosingByAccountId?.[row.linkedLoanAccountId] ?? null)
        : null,
      remainingPrincipal: loan?.remainingPrincipal ?? null,
    });
    const adjusted = remainingForInventoryNet(
      remaining,
      loan,
      input.baseCurrency,
    );
    if (
      !illiquidHomeLeftOutForMissingFx({
        moduleEnabled: input.moduleEnabled,
        isActive: row.isActive !== false,
        includeInTotal: Boolean(row.includeInTotal),
        yourNative: parseOptionalNonNegativeAmount(row.yourValue),
        yourCurrency: row.nativeCurrency,
        yourValueBase: yourValueBaseForNet(row, input.baseCurrency),
        baseCurrency: input.baseCurrency,
        loanNativeCurrency: loan?.nativeCurrency,
        remainingKnown: remaining.kind === "known",
        remainingBase: adjusted.kind === "known" ? adjusted.amount : null,
      })
    ) {
      continue;
    }
    ids.push(row.id);
  }
  return ids;
}

/**
 * Loans kept out of Übersicht and the Konten ring because the linked home
 * has no FX rate. The loan row is marked the same way as the home.
 */
export function linkedLoanIdsHeldForMissingHomeFx(input: {
  rows: readonly AccountsStripInventoryRow[];
  loanRows?: readonly AccountsStripInventoryRow[];
  moduleEnabled: boolean;
  baseCurrency?: string | null;
  statementClosingByAccountId?: Readonly<
    Record<string, number | string | null>
  >;
}): ReadonlySet<string> {
  const homes = new Set(illiquidFxExcludedHomeIds(input));
  const held = new Set<string>();
  for (const row of input.rows) {
    if (!homes.has(row.id)) continue;
    const loanId = row.linkedLoanAccountId?.trim();
    if (loanId) held.add(loanId);
  }
  return held;
}

function illiquidInventoryNetForRow(
  row: AccountsStripInventoryRow,
  loan: AccountsStripInventoryRow | undefined,
  moduleEnabled: boolean,
  statementClosingByAccountId?: Readonly<
    Record<string, number | string | null>
  >,
  baseCurrency?: string | null,
): IlliquidNetEquityBase {
  const remaining = composeRemainingPrincipal({
    linked: Boolean(row.linkedLoanAccountId),
    loanSource: loan?.aisRemoteKind === "loan" ? "ais" : loan ? "manual" : null,
    statementClosingBalance: row.linkedLoanAccountId
      ? (statementClosingByAccountId?.[row.linkedLoanAccountId] ?? null)
      : null,
    remainingPrincipal: loan?.remainingPrincipal ?? null,
  });
  return illiquidNetEquityBase({
    moduleEnabled,
    isActive: row.isActive !== false,
    includeInTotal: Boolean(row.includeInTotal),
    yourValueBase: yourValueBaseForNet(row, baseCurrency),
    remaining: remainingForInventoryNet(remaining, loan, baseCurrency),
  });
}

/**
 * Net equity after FX. A missing rate is null, never 1, so the home or the
 * loan drops out of the total instead of being counted in the wrong currency.
 */
export function illiquidEquityAfterFx(input: {
  moduleEnabled: boolean;
  isActive: boolean;
  includeInTotal: boolean;
  yourNative: number | null;
  yourCurrency: string;
  remaining: RemainingPrincipalCompose;
  /** Set when a linked loan row exists. Null skips loan conversion. */
  loanCurrency: string | null;
  baseCurrency: string;
  rates: ReadonlyMap<string, number>;
}): IlliquidNetEquityBase {
  const yourBase = amountInBaseCurrency(
    input.yourNative,
    input.yourCurrency,
    input.baseCurrency,
    input.rates,
  );
  let remaining = input.remaining;
  if (remaining.kind === "known" && input.loanCurrency) {
    const converted = amountInBaseCurrency(
      remaining.amount,
      input.loanCurrency,
      input.baseCurrency,
      input.rates,
    );
    remaining =
      converted == null
        ? { kind: "unknown" }
        : { kind: "known", amount: converted };
  }
  return illiquidNetEquityBase({
    moduleEnabled: input.moduleEnabled,
    isActive: input.isActive,
    includeInTotal: input.includeInTotal,
    yourValueBase: yourBase,
    remaining,
  });
}

/** Illiquid page strip: gold = included nets; count = inventory, not holdings. */
export function illiquidInventoryStripStats(input: {
  rows: readonly AccountsStripInventoryRow[];
  /** Full ledger when `rows` is a filtered surface (illiquid view). */
  loanRows?: readonly AccountsStripInventoryRow[];
  moduleEnabled: boolean;
  baseCurrency?: string | null;
  statementClosingByAccountId?: Readonly<
    Record<string, number | string | null>
  >;
}): IlliquidInventoryStripStats {
  const loanById = loanByIdFromRows(input.loanRows ?? input.rows);
  let includedNet = 0;
  let includedCount = 0;
  const includedIds: string[] = [];
  let assetCount = 0;
  for (const row of input.rows) {
    if (!isIlliquidAccountType(row.accountType)) continue;
    assetCount += 1;
    const loan = row.linkedLoanAccountId
      ? loanById.get(row.linkedLoanAccountId)
      : undefined;
    const net = illiquidInventoryNetForRow(
      row,
      loan,
      input.moduleEnabled,
      input.statementClosingByAccountId,
      input.baseCurrency,
    );
    if (!net.contribute) continue;
    includedNet += net.net;
    includedCount += 1;
    includedIds.push(row.id);
  }
  return { includedNet, includedCount, includedIds, assetCount };
}

/** Owner-group amount on the illiquid list — included nets only, else omit. */
export function illiquidOwnerGroupIncludedNet(input: {
  rows: readonly AccountsStripInventoryRow[];
  loanRows?: readonly AccountsStripInventoryRow[];
  moduleEnabled: boolean;
  baseCurrency?: string | null;
  statementClosingByAccountId?: Readonly<
    Record<string, number | string | null>
  >;
}): number | null {
  const stats = illiquidInventoryStripStats(input);
  return stats.includedCount > 0 ? stats.includedNet : null;
}

/**
 * Accounts registry strip gold — real accounts only. Illiquid rows are not
 * accounts; their nets live on Overview / the illiquid surface. A linked loan
 * stays in this total as its own account (signed Restschuld).
 */
export function accountsStripInventoryTotal(input: {
  rows: readonly AccountsStripInventoryRow[];
}): number {
  let sum = 0;
  for (const row of input.rows) {
    if (isIlliquidAccountType(row.accountType)) continue;
    if (row.accountType === "receivable") continue;
    const value = Number(row.totalValue);
    if (Number.isFinite(value)) sum += value;
  }
  return sum;
}

export type BridgeTotals = {
  marketAum: number;
  illiquidNet: number;
  /** Included loans-given open balance in portfolio base. */
  receivableNet: number;
  /** Report funds and managed strategies. In wealth, not in the day book. */
  statementNet: number;
  contributingCount: number;
  totalWealth: number;
};

export function composeBridgeTotals(input: {
  marketAum: number;
  illiquidNet: number;
  contributingCount: number;
  receivableNet?: number;
  statementNet?: number;
}): BridgeTotals {
  const marketAum = Number.isFinite(input.marketAum) ? input.marketAum : 0;
  const illiquidNet = Number.isFinite(input.illiquidNet)
    ? input.illiquidNet
    : 0;
  const receivableNet = Number.isFinite(input.receivableNet)
    ? (input.receivableNet ?? 0)
    : 0;
  const statementNet = Number.isFinite(input.statementNet)
    ? (input.statementNet ?? 0)
    : 0;
  return {
    marketAum,
    illiquidNet,
    receivableNet,
    statementNet,
    contributingCount: Math.max(0, input.contributingCount),
    totalWealth: marketAum + illiquidNet + receivableNet + statementNet,
  };
}

export function withIlliquidAllocationSlices<
  T extends {
    key: string;
    value: number;
    pct: number;
    label: string;
    fill: string;
  },
>(
  slices: T[],
  illiquidNet: number,
  contributingCount: number,
  totalWealth: number,
  label: string,
  fill: string,
): T[] {
  if (contributingCount <= 0) return slices;
  const wealth = totalWealth === 0 ? illiquidNet : totalWealth;
  if (wealth === 0) return slices;
  const remapped = slices.map((slice) => ({
    ...slice,
    pct: (slice.value / wealth) * 100,
  }));
  remapped.push({
    ...(slices[0] ?? {
      key: "illiquid",
      label,
      value: illiquidNet,
      pct: 0,
      fill,
    }),
    key: "illiquid",
    label,
    value: illiquidNet,
    pct: (illiquidNet / wealth) * 100,
    fill,
  } as T);
  return remapped.sort((a, b) => b.value - a.value);
}
