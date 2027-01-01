import {
  accountListDisplayValue,
  accountListIsPortemonnaie,
  isCashOnHandAccount,
} from "@/lib/captain/accounts/accounts-settings-shared";
import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";
import {
  isBtcAccountType,
  isCashAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import type { BridgeNetWorthScope } from "@/lib/captain/bridge/family-wealth-shared";
import { classifyTreasuryBucket } from "@/lib/captain/bridge/treasury-shared";

/**
 * Two-line rows (name + “6 Konten”) until a desktop card would outgrow the
 * wealth chart. Past this, the count moves onto the name line.
 */
export const BRIDGE_ACCOUNT_CARD_COMFORT_ROWS = 8;

export function bridgeAccountCardNeedsDenseRows(rowCount: number): boolean {
  return rowCount > BRIDGE_ACCOUNT_CARD_COMFORT_ROWS;
}

/** Glance groups on Übersicht. Sachwerte are the illiquid slice of Vermögen. */
export type BridgeAccountCardGroupId =
  | "cash"
  | "obligations"
  | "investments"
  | "illiquid"
  | "receivables";

/**
 * One line per type. Several Konten of the same type add up.
 * A plain line opens `/accounts?slice=` for that same type.
 */
export type BridgeAccountSummaryId =
  | "giro"
  | "savings"
  | "bausparen"
  | "card"
  | "cashOnHand"
  | "depot"
  | "bitcoin"
  | "loan"
  | "membership"
  | "other"
  | "illiquidHome"
  | "illiquidVehicle"
  | "illiquidValuable"
  | "illiquidMisc"
  | "illiquid"
  | "receivable";

export type BridgeAccountCardSource = {
  /** Account id. Required to attach a live mark. */
  id?: string;
  /** "Girokonto" or a bank's name keeps the account out of cash on hand. */
  name?: string | null;
  accountType: string;
  isActive?: boolean;
  aisRemoteKind?: string | null;
  hasBankLink?: boolean;
  /** Set on a bank or broker shell. Empty means there is no bank identity. */
  institutionName?: string | null;
  ibanLast4?: string | null;
  /** Designated EUR Portemonnaie. Still `bank_cash`, still the last Bargeld row. */
  isPortemonnaie?: boolean | null;
  totalValue: number;
  positionCount: number;
  actualsNet?: number;
  actualsCount?: number;
  connectionStatus?: string | null;
  remainingPrincipal?: number | string | null;
  remainingPrincipalBase?: number | null;
};

/** Live base mark for one account. Same qty × price × FX book as Vermögen. */
export type BridgeAccountLiveMark = {
  /** Cash + invested. Unified rows use this. */
  value: number;
  /** Cash sleeve. Household rows use this. */
  cash?: number;
  /** Invested sleeve. Portfolio rows use this. Includes Bitcoin. */
  invested?: number;
  /** Bitcoin inside `invested`, from the shared asset-class split. */
  btc?: number;
  /** BLAKE2b XBT inside `invested`. Absent is zero. */
  xbt?: number;
  positionCount: number;
};

/**
 * Headline the Konten card must add up to.
 * Illiquid net is included only on the unified book.
 */
export type BridgeAccountIlliquidLine = {
  accountType: string;
  value: number;
  /** Set when the row is Other. Still stored as `valuable`. */
  itemKind?: string | null;
};

export type BridgeAccountWealthTarget = {
  total: number;
  illiquidNet?: number;
  illiquidCount?: number;
  /** One contribution per Sachwert. The card sums these into a type line. */
  illiquidLines?: readonly BridgeAccountIlliquidLine[];
  /** Loans given, open balance in portfolio base. Unified book only. */
  receivableNet?: number;
  receivableCount?: number;
  /**
   * Managed-strategy Endwert in portfolio base. Added to the depot line on
   * portfolio and unified books. Funds stay in the live marks.
   */
  statementSleeveNet?: number;
  /** Depots that hold those Strategien. A Depot already counted stays one. */
  statementSleeveAccountIds?: readonly string[];
};

/** Home and property share one Immobilie line. Other is its own line. */
export function illiquidSummaryId(
  accountType: string,
  itemKind?: string | null,
): BridgeAccountSummaryId {
  if (accountType === "vehicle") return "illiquidVehicle";
  if (accountType === "valuable") {
    return itemKind === "misc" ? "illiquidMisc" : "illiquidValuable";
  }
  if (accountType === "home" || accountType === "property")
    return "illiquidHome";
  return "illiquid";
}

/**
 * A known Restschuld that is not already inside a contributing Sachwert.
 * Linked debt stays in that Sachwert net. Paid off and unknown add nothing.
 */
export type StandaloneLoanObligationRow = {
  id: string;
  isActive?: boolean;
  /** True only when Konten already shows a signed Restschuld. */
  loanBalanceKnown?: boolean;
  totalValue: number;
  linkedLoanAccountId?: string | null;
};

/**
 * Loans that form the Finanzierung Kredit line.
 * A contributing Sachwert already nets its linked Darlehen, so that loan is out.
 * Paid off, inactive, and unknown Restschuld add nothing.
 */
/** Loan ids already inside a contributing Sachwert. Not a second Restschuld. */
export function loanIdsInsideContributingIlliquid(
  rows: readonly { id: string; linkedLoanAccountId?: string | null }[],
  contributingIlliquidIds: ReadonlySet<string>,
): ReadonlySet<string> {
  const absorbed = new Set<string>();
  for (const row of rows) {
    if (!contributingIlliquidIds.has(row.id)) continue;
    const loanId = row.linkedLoanAccountId?.trim();
    if (loanId) absorbed.add(loanId);
  }
  return absorbed;
}

export function standaloneLoanRows<T extends StandaloneLoanObligationRow>(
  rows: readonly T[],
  contributingIlliquidIds: ReadonlySet<string>,
): T[] {
  const absorbed = loanIdsInsideContributingIlliquid(
    rows,
    contributingIlliquidIds,
  );
  const included: T[] = [];
  for (const row of rows) {
    if (row.isActive === false) continue;
    if (row.loanBalanceKnown !== true) continue;
    if (absorbed.has(row.id)) continue;
    if (!Number.isFinite(row.totalValue) || row.totalValue === 0) continue;
    included.push(row);
  }
  return included;
}

/**
 * Active Sachwerte with includeInTotal === true and a linked loan that are
 * hidden because the illiquid module is off or plan-gated (Free / self-host).
 * Absorbing their linked loans prevents those loans from counting as standalone
 * debt when their paired asset is hidden.
 */
export function hiddenIlliquidIdsForLoanAbsorption(
  rows: readonly {
    id: string;
    accountType?: string | null;
    isActive?: boolean;
    includeInTotal?: boolean | null;
    linkedLoanAccountId?: string | null;
  }[],
  moduleEnabled: boolean,
): string[] {
  if (moduleEnabled) return [];
  const ids: string[] = [];
  for (const row of rows) {
    if (row.isActive === false) continue;
    if (!isIlliquidAccountType(row.accountType)) continue;
    if (row.includeInTotal !== true) continue;
    if (!row.linkedLoanAccountId?.trim()) continue;
    ids.push(row.id);
  }
  return ids;
}

/**
 * Homes whose linked loan is already inside equity, plus homes left out only
 * because an FX rate is missing, plus hidden Sachwerte whose module is off /
 * plan-gated. The extra sets keep those loans out of standalone Restschuld.
 */
export function illiquidIdsForLoanAbsorption(
  contributingIds: Iterable<string>,
  fxExcludedHomeIds: Iterable<string>,
  hiddenIlliquidIds: Iterable<string> = [],
): Set<string> {
  return new Set([
    ...contributingIds,
    ...fxExcludedHomeIds,
    ...hiddenIlliquidIds,
  ]);
}

export type BridgeFxMissingAccount = {
  id: string;
  isActive?: boolean;
  loanFxMissing?: boolean;
  linkedLoanAccountId?: string | null;
};

/**
 * Homes, holdings, and standalone loans left out of Übersicht for a missing rate.
 * A loan already inside a contributing Sachwert, or inside a home dropped for
 * the same missing rate, is not a second item.
 */
export function countBridgeFxMissingItems(input: {
  holdingFxMissingCount: number;
  fxExcludedHomeIds: readonly string[];
  contributingHomeIds: readonly string[];
  hiddenIlliquidIds?: readonly string[];
  accounts: readonly BridgeFxMissingAccount[];
}): number {
  const hidden = input.hiddenIlliquidIds ?? [];
  const absorbed = loanIdsInsideContributingIlliquid(
    input.accounts,
    illiquidIdsForLoanAbsorption(
      input.contributingHomeIds,
      input.fxExcludedHomeIds,
      hidden,
    ),
  );
  const homeIds = new Set([
    ...input.contributingHomeIds,
    ...input.fxExcludedHomeIds,
    ...hidden,
  ]);
  let loans = 0;
  for (const row of input.accounts) {
    if (row.isActive === false) continue;
    if (row.loanFxMissing !== true) continue;
    if (homeIds.has(row.id) || absorbed.has(row.id)) continue;
    loans += 1;
  }
  const holdings =
    Number.isFinite(input.holdingFxMissingCount) &&
    input.holdingFxMissingCount > 0
      ? Math.trunc(input.holdingFxMissingCount)
      : 0;
  return holdings + input.fxExcludedHomeIds.length + loans;
}

export function standaloneLoanObligations(
  rows: readonly StandaloneLoanObligationRow[],
  contributingIlliquidIds: ReadonlySet<string>,
): { total: number; marks: Record<string, BridgeAccountLiveMark> } {
  const marks: Record<string, BridgeAccountLiveMark> = {};
  let total = 0;
  for (const row of standaloneLoanRows(rows, contributingIlliquidIds)) {
    marks[row.id] = {
      value: row.totalValue,
      cash: row.totalValue,
      invested: 0,
      positionCount: 1,
    };
    total += row.totalValue;
  }
  return { total, marks };
}

/** Per-account sleeves from the same rows that build Vermögen. */
export function bridgeAccountLiveMarksFromRows(
  rows: readonly {
    accountId: string;
    assetClass: string;
    marketValue: number | null;
    symbol?: string | null;
    accountType?: string | null;
  }[],
): Record<string, BridgeAccountLiveMark> {
  const marks: Record<string, BridgeAccountLiveMark> = {};
  for (const row of rows) {
    if (!row.accountId) continue;
    const amount = Number.isFinite(row.marketValue ?? Number.NaN)
      ? (row.marketValue as number)
      : 0;
    const mark = marks[row.accountId] ?? {
      value: 0,
      cash: 0,
      invested: 0,
      btc: 0,
      xbt: 0,
      positionCount: 0,
    };
    const bucket = classifyTreasuryBucket({
      symbol: row.symbol ?? "",
      assetClass: row.assetClass,
      marketValue: amount,
      accountType: row.accountType,
    });
    // Preserve prior liability sleeve so value rebuild does not drop cards.
    const priorDebt =
      (mark.value ?? 0) - (mark.cash ?? 0) - (mark.invested ?? 0);
    if (bucket === "cash") mark.cash = (mark.cash ?? 0) + amount;
    else if (bucket === "debt") {
      // Credit-card liabilities: not cash, not securities.
    } else {
      mark.invested = (mark.invested ?? 0) + amount;
      if (bucket === "btc") mark.btc = (mark.btc ?? 0) + amount;
      if (bucket === "xbt") mark.xbt = (mark.xbt ?? 0) + amount;
    }
    const debt = priorDebt + (bucket === "debt" ? amount : 0);
    mark.value = (mark.cash ?? 0) + (mark.invested ?? 0) + debt;
    mark.positionCount += 1;
    marks[row.accountId] = mark;
  }
  return marks;
}

export type BridgeAccountCardRow = {
  id: BridgeAccountSummaryId;
  /** Mark glyph. Not a single bank logo — this row is a type. */
  accountType: string;
  count: number;
  value: number;
  label: string;
  /** Synthetic gap. Not a Konten filter. */
  remainder?: boolean;
};

export type BridgeAccountCardGroup = {
  id: BridgeAccountCardGroupId;
  rows: BridgeAccountCardRow[];
};

export type BridgeAccountCardModel = {
  groups: BridgeAccountCardGroup[];
  net: number;
};

const SUMMARY_ORDER: readonly {
  id: BridgeAccountSummaryId;
  group: BridgeAccountCardGroupId;
  accountType: string;
}[] = [
  { id: "giro", group: "cash", accountType: "bank_cash" },
  { id: "savings", group: "cash", accountType: "bank_cash" },
  { id: "bausparen", group: "cash", accountType: "bank_cash" },
  // Last Bargeld row. A cash row after Karten opens a second Bargeld heading.
  { id: "cashOnHand", group: "cash", accountType: "bank_cash" },
  { id: "card", group: "obligations", accountType: "credit_card" },
  { id: "loan", group: "obligations", accountType: "loan" },
  { id: "other", group: "obligations", accountType: "other" },
  { id: "depot", group: "investments", accountType: "bank_portfolio" },
  { id: "bitcoin", group: "investments", accountType: "btc_wallet" },
  { id: "membership", group: "investments", accountType: "membership" },
  { id: "illiquidHome", group: "illiquid", accountType: "home" },
  { id: "illiquidVehicle", group: "illiquid", accountType: "vehicle" },
  { id: "illiquidValuable", group: "illiquid", accountType: "valuable" },
  { id: "illiquidMisc", group: "illiquid", accountType: "misc" },
  { id: "illiquid", group: "illiquid", accountType: "home" },
  { id: "receivable", group: "receivables", accountType: "receivable" },
];

/**
 * A designated Portemonnaie already owns the Konten row.
 * Nameless manual cash (no link, bank, or IBAN) used to share that row.
 */
export function bridgeDesignatedPortemonnaiePresent(
  rows: readonly {
    accountType?: string | null;
    isPortemonnaie?: boolean | null;
  }[],
): boolean {
  return rows.some((row) => accountListIsPortemonnaie(row));
}

export function bridgeAccountSummaryId(
  input: {
    name?: string | null;
    accountType: string;
    aisRemoteKind?: string | null;
    hasBankLink?: boolean;
    institutionName?: string | null;
    ibanLast4?: string | null;
    isPortemonnaie?: boolean | null;
  },
  /**
   * Set when this book already has a designated Portemonnaie.
   * The nameless-cash heuristic stays only for books that never set the flag,
   * so an old Bar box still has a row. It must not add Giro into the wallet.
   */
  book?: { designatedPortemonnaie?: boolean },
): BridgeAccountSummaryId | null {
  if (input.accountType === "receivable") return null;
  if (isIlliquidAccountType(input.accountType)) return null;
  if (input.accountType === "loan") return "loan";
  if (input.accountType === "membership") return "membership";
  if (input.accountType === "credit_card") return "card";
  // Flag wins over a leftover bank name, IBAN, or remote kind `cash` (that is Giro).
  if (accountListIsPortemonnaie(input)) return "cashOnHand";
  const kind = input.aisRemoteKind?.trim().toLowerCase() ?? "";
  if (kind === "membership") return "membership";
  if (kind === "loan") return "loan";
  if (kind === "savings") return "savings";
  if (kind === "bausparen") return "bausparen";
  if (kind === "card") return "card";
  if (kind === "depot" || input.accountType === "bank_portfolio")
    return "depot";
  if (isBtcAccountType(input.accountType)) return "bitcoin";
  if (kind === "cash") return "giro";
  if (isCashAccountType(input.accountType)) {
    if (book?.designatedPortemonnaie) return "giro";
    return isCashOnHandAccount(input) ? "cashOnHand" : "giro";
  }
  if (input.accountType === "other") return "other";
  return null;
}

const SCOPE_GROUPS: Record<
  BridgeNetWorthScope,
  readonly BridgeAccountCardGroupId[]
> = {
  unified: ["cash", "obligations", "investments", "illiquid", "receivables"],
  household: ["cash", "obligations"],
  portfolio: ["investments"],
};

/**
 * Household still shows depot cash and a membership share under Cash.
 * Portemonnaie stays the last Bargeld row, before Finanzierung.
 */
const HOUSEHOLD_EMIT_ORDER: readonly BridgeAccountSummaryId[] = [
  "giro",
  "savings",
  "bausparen",
  "depot",
  "membership",
  "bitcoin",
  "cashOnHand",
  "card",
  "loan",
  "other",
];

function sleeveAmount(
  mark: BridgeAccountLiveMark,
  scope: BridgeNetWorthScope,
): number {
  if (scope === "household") return mark.cash ?? 0;
  if (scope === "portfolio") return mark.invested ?? 0;
  return mark.value;
}

function effectiveGroup(
  id: BridgeAccountSummaryId,
  scope: BridgeNetWorthScope,
): BridgeAccountCardGroupId {
  const spec = SUMMARY_ORDER.find((item) => item.id === id);
  const group = spec?.group ?? "obligations";
  // Depot cash and a membership share are cash in the household gold.
  // Leaving the share out made foldWealthGap paint it as Sonstiges.
  if (scope === "household" && group === "investments") {
    return "cash";
  }
  return group;
}

/** Row label. Count above 1 uses the plural of that type. */
export type BridgeAccountCardLabelInput = {
  id: BridgeAccountSummaryId;
  count: number;
};

function emitAccountCard(
  buckets: ReadonlyMap<
    BridgeAccountSummaryId,
    { count: number; value: number }
  >,
  labelFor: (row: BridgeAccountCardLabelInput) => string,
  scope: BridgeNetWorthScope,
  order: readonly BridgeAccountSummaryId[],
  remainderIds?: ReadonlySet<BridgeAccountSummaryId>,
  options?: { keepZeroCashOnHand?: boolean },
): BridgeAccountCardModel | null {
  const groups: BridgeAccountCardGroup[] = [];
  let net = 0;
  let current: BridgeAccountCardGroup | null = null;
  const allowed = new Set(SCOPE_GROUPS[scope]);
  for (const id of order) {
    const group = effectiveGroup(id, scope);
    if (!allowed.has(group)) continue;
    const bucket = buckets.get(id);
    const keepZero =
      id === "cashOnHand" && options?.keepZeroCashOnHand === true;
    if (!bucket || (bucket.value === 0 && !keepZero)) continue;
    const spec = SUMMARY_ORDER.find((item) => item.id === id);
    if (!current || current.id !== group) {
      current = { id: group, rows: [] };
      groups.push(current);
    }
    current.rows.push({
      id,
      accountType: spec?.accountType ?? "other",
      count: bucket.count,
      value: bucket.value,
      label: labelFor({ id, count: bucket.count }),
      ...(remainderIds?.has(id) ? { remainder: true } : {}),
    });
    net += bucket.value;
  }
  // Order investments by descending financial weight so small memberships sit below larger holdings.
  for (const group of groups) {
    if (group.id === "investments" && group.rows.length > 1) {
      group.rows.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    }
  }
  if (groups.length === 0) return null;
  return { groups, net };
}

/**
 * Keep every row, and move the difference onto the invested line
 * (otherwise the largest line) so Netto stays the displayed total.
 */
export function shiftBridgeAccountCardToTotal(
  model: BridgeAccountCardModel,
  total: number,
): BridgeAccountCardModel {
  const gap = total - model.net;
  if (!Number.isFinite(total)) return model;
  if (!Number.isFinite(gap) || Math.abs(gap) <= 1e-8) {
    return { ...model, net: total };
  }
  const groups = model.groups.map((group) => ({
    ...group,
    rows: group.rows.map((row) => ({ ...row })),
  }));
  let host: BridgeAccountCardRow | null = null;
  const prefer = groups.find((group) => group.id === "investments");
  const pool = prefer && prefer.rows.length > 0 ? prefer.rows : null;
  const rows = pool ?? groups.flatMap((group) => group.rows);
  for (const row of rows) {
    if (!host || Math.abs(row.value) > Math.abs(host.value)) host = row;
  }
  if (host) host.value += gap;
  return { groups, net: total };
}

/**
 * Group that takes a Sonstiges remainder: Finanzierung where the focus shows
 * it, else the focus's own group. Anlagen once got a Finanzierung group it
 * never shows (2026-12-21).
 */
function remainderGroupId(
  scope: BridgeNetWorthScope,
): BridgeAccountCardGroupId {
  const shown = SCOPE_GROUPS[scope];
  if (shown.includes("obligations")) return "obligations";
  return shown[shown.length - 1] ?? "obligations";
}

/**
 * Depots a Strategie adds to the depot count. A Depot already counted from
 * its holdings is not a second one (2026-12-21). Without ids, a Strategie
 * only opens the line when no Depot is on it yet.
 */
function sleeveDepotCount(
  sleeveAccountIds: readonly string[] | undefined,
  counted: ReadonlySet<string>,
  depotLineOpen: boolean,
): number {
  const fresh = new Set(
    (sleeveAccountIds ?? []).filter((id) => !counted.has(id)),
  ).size;
  return depotLineOpen ? fresh : Math.max(fresh, 1);
}

function foldWealthGap(
  model: BridgeAccountCardModel,
  total: number,
  labelFor: (row: BridgeAccountCardLabelInput) => string,
  scope: BridgeNetWorthScope,
): BridgeAccountCardModel {
  const gap = total - model.net;
  if (!Number.isFinite(gap) || Math.abs(gap) <= 1e-8) {
    return { ...model, net: total };
  }
  const groups = model.groups.map((group) => ({
    ...group,
    rows: group.rows.map((row) => ({ ...row })),
  }));
  const other = groups
    .flatMap((group) => group.rows)
    .find((row) => row.id === "other");
  if (other) {
    other.value += gap;
    return { groups, net: total };
  }
  let largest: BridgeAccountCardRow | null = null;
  for (const group of groups) {
    for (const row of group.rows) {
      if (!largest || Math.abs(row.value) > Math.abs(largest.value)) {
        largest = row;
      }
    }
  }
  // Half a cent can sit on the largest line. Anything visible gets its own row.
  if (largest && Math.abs(gap) < 0.005) {
    largest.value += gap;
  } else {
    const otherRow: BridgeAccountCardRow = {
      id: "other",
      accountType: "other",
      count: 1,
      value: gap,
      label: labelFor({ id: "other", count: 1 }),
      remainder: true,
    };
    // A loan or card already opened Finanzierung. A second group reuses the
    // same id and React drops one of the mix-bar segments.
    const groupId = remainderGroupId(scope);
    const host = groups.find((group) => group.id === groupId);
    if (host) {
      host.rows.push(otherRow);
    } else {
      groups.push({ id: groupId, rows: [otherRow] });
    }
  }
  return { groups, net: total };
}

/**
 * Rows are the scoped book. Netto is the headline.
 * A booking-only cash box stays off this card.
 * A known loan Restschuld is a Kredit line unless a contributing Sachwert
 * already nets that same debt.
 */
function projectWealthAccountCard(
  rows: readonly BridgeAccountCardSource[],
  labelFor: (row: BridgeAccountCardLabelInput) => string,
  scope: BridgeNetWorthScope,
  liveMarks: Readonly<Record<string, BridgeAccountLiveMark>> | undefined,
  wealth: BridgeAccountWealthTarget,
  designatedPortemonnaie: boolean,
): BridgeAccountCardModel | null {
  const buckets = new Map<
    BridgeAccountSummaryId,
    { count: number; value: number }
  >();
  const book = { designatedPortemonnaie };
  const add = (
    id: BridgeAccountSummaryId,
    value: number,
    count = 1,
  ): boolean => {
    if (!Number.isFinite(value)) return false;
    // A 0 Portemonnaie still belongs on Konten. Other empty lines stay off.
    if (value === 0 && !(id === "cashOnHand" && designatedPortemonnaie)) {
      return false;
    }
    const bucket = buckets.get(id);
    if (bucket) {
      bucket.count += count;
      bucket.value += value;
    } else {
      buckets.set(id, { count, value });
    }
    return true;
  };

  const seen = new Set<string>();
  /** Accounts already counted on a line in this focus. */
  const counted = new Set<string>();
  for (const row of rows) {
    if (!row.id) continue;
    const mark = liveMarks?.[row.id];
    if (!mark) continue;
    seen.add(row.id);
    const amount = sleeveAmount(mark, scope);
    if (isIlliquidAccountType(row.accountType)) {
      if (scope === "unified") {
        add(illiquidSummaryId(row.accountType), amount);
      } else {
        add("other", amount);
      }
      continue;
    }
    const id = bridgeAccountSummaryId(row, book);
    if (!id) continue;
    if (add(id, amount)) counted.add(row.id);
  }
  for (const [accountId, mark] of Object.entries(liveMarks ?? {})) {
    if (seen.has(accountId)) continue;
    add("other", sleeveAmount(mark, scope));
  }
  const remainderIds = new Set<BridgeAccountSummaryId>();
  if (scope !== "household") {
    const sleeve = wealth.statementSleeveNet ?? 0;
    if (Number.isFinite(sleeve) && sleeve !== 0) {
      add(
        "depot",
        sleeve,
        sleeveDepotCount(
          wealth.statementSleeveAccountIds,
          counted,
          buckets.has("depot"),
        ),
      );
    }
  }
  if (scope === "unified") {
    const lines = wealth.illiquidLines ?? [];
    if (lines.length > 0) {
      let lineSum = 0;
      for (const line of lines) {
        if (!Number.isFinite(line.value) || line.value === 0) continue;
        lineSum += line.value;
        add(illiquidSummaryId(line.accountType, line.itemKind), line.value);
      }
      const gap = (wealth.illiquidNet ?? 0) - lineSum;
      if (Math.abs(gap) > 1e-8) {
        add("illiquid", gap);
        remainderIds.add("illiquid");
      }
    } else if ((wealth.illiquidNet ?? 0) !== 0) {
      add(
        "illiquid",
        wealth.illiquidNet ?? 0,
        Math.max(wealth.illiquidCount ?? 0, 1),
      );
    }
    const receivableNet = wealth.receivableNet ?? 0;
    if (Number.isFinite(receivableNet) && receivableNet !== 0) {
      add(
        "receivable",
        receivableNet,
        Math.max(wealth.receivableCount ?? 0, 1),
      );
    }
  }

  const order =
    scope === "household"
      ? HOUSEHOLD_EMIT_ORDER
      : SUMMARY_ORDER.map((item) => item.id);
  const model = emitAccountCard(buckets, labelFor, scope, order, remainderIds, {
    keepZeroCashOnHand: designatedPortemonnaie,
  });
  if (!model) {
    if (!Number.isFinite(wealth.total) || wealth.total === 0) return null;
    return foldWealthGap(
      {
        groups: [],
        net: 0,
      },
      wealth.total,
      labelFor,
      scope,
    );
  }
  return foldWealthGap(model, wealth.total, labelFor, scope);
}

/**
 * Type totals for the wealth chapter.
 * With a wealth target, every row is a slice of that headline, and Netto is that number.
 * Sachwerte are the illiquid slice. A booking-only cash box is not part of Vermögen.
 * Pass a standalone loan mark to count a payout loan that no Sachwert already nets.
 * Without a target, holdings prefer the live mark and a box with no mark keeps Istwerte.
 */
export function projectBridgeAccountCard(
  rows: readonly BridgeAccountCardSource[],
  labelFor: (row: BridgeAccountCardLabelInput) => string,
  scope: BridgeNetWorthScope = "unified",
  liveMarks?: Readonly<Record<string, BridgeAccountLiveMark>>,
  wealth?: BridgeAccountWealthTarget,
): BridgeAccountCardModel | null {
  const designatedPortemonnaie = bridgeDesignatedPortemonnaiePresent(rows);
  if (wealth) {
    return projectWealthAccountCard(
      rows,
      labelFor,
      scope,
      liveMarks,
      wealth,
      designatedPortemonnaie,
    );
  }
  const buckets = new Map<
    BridgeAccountSummaryId,
    { count: number; value: number }
  >();
  const book = { designatedPortemonnaie };
  for (const row of rows) {
    if (row.isActive === false) continue;
    const id = bridgeAccountSummaryId(row, book);
    if (!id) continue;
    const mark = row.id ? liveMarks?.[row.id] : undefined;
    const value = accountListDisplayValue({
      accountType: row.accountType,
      holdingsValue: mark?.value ?? row.totalValue,
      positionCount: mark?.positionCount ?? row.positionCount,
      actualsNet: row.actualsNet ?? 0,
      actualsCount: row.actualsCount ?? 0,
      connectionStatus: row.connectionStatus,
      hasBankLink: row.hasBankLink,
      remoteKind: row.aisRemoteKind,
      remainingPrincipal: row.remainingPrincipalBase ?? row.remainingPrincipal,
    });
    const bucket = buckets.get(id);
    if (bucket) {
      bucket.count += 1;
      bucket.value += value;
    } else {
      buckets.set(id, { count: 1, value });
    }
  }

  const groups: BridgeAccountCardGroup[] = [];
  let net = 0;
  let current: BridgeAccountCardGroup | null = null;
  const allowed = new Set(SCOPE_GROUPS[scope]);
  for (const spec of SUMMARY_ORDER) {
    if (!allowed.has(spec.group)) continue;
    const bucket = buckets.get(spec.id);
    if (!bucket) continue;
    if (!current || current.id !== spec.group) {
      current = { id: spec.group, rows: [] };
      groups.push(current);
    }
    current.rows.push({
      id: spec.id,
      accountType: spec.accountType,
      count: bucket.count,
      value: bucket.value,
      label: labelFor({ id: spec.id, count: bucket.count }),
    });
    net += bucket.value;
  }
  // Order investments by descending financial weight so small memberships sit below larger holdings.
  for (const group of groups) {
    if (group.id === "investments" && group.rows.length > 1) {
      group.rows.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    }
  }
  if (groups.length === 0) return null;
  return { groups, net };
}
