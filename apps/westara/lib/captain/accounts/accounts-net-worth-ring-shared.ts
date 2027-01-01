import {
  composeBridgeTotals,
  illiquidFxExcludedHomeIds,
  illiquidInventoryStripStats,
} from "@/lib/captain/accounts/illiquid-net-shared";
import {
  isIlliquidAccountType,
  isLoanEligibleOther,
} from "@/lib/captain/accounts/illiquid-shared";
import {
  hiddenIlliquidIdsForLoanAbsorption,
  illiquidIdsForLoanAbsorption,
  loanIdsInsideContributingIlliquid,
  standaloneLoanObligations,
} from "@/lib/captain/bridge/bridge-account-card-shared";
import {
  type BridgeNetWorthScope,
  bridgeScopedWealthTotal,
} from "@/lib/captain/bridge/family-wealth-shared";
import {
  TREASURY_RING_SLICE_ORDER,
  treasuryRingStartShare,
} from "@/lib/captain/bridge/treasury-ring-order-shared";
import {
  allocationBucketPercents,
  largestRemainderPercents,
} from "@/lib/captain/bridge/treasury-shared";
import { isReceivableAccountType } from "@/lib/captain/receivables/receivable-types-shared";

/**
 * Registry net-worth ring. Groups come from the page's real account types.
 * Debts are not an asset slice — they are a separate inner arc.
 */

const ACCOUNTS_GROUP_FOR_TREASURY_SLICE = {
  equities: "investments",
  cash: "cash",
  btc: "bitcoin",
  xbt: "xbt",
} as const;

/** Header slice order, then the Konten-only groups. Legend uses this too. */
export const ACCOUNTS_NET_WORTH_GROUP_ORDER = [
  ...TREASURY_RING_SLICE_ORDER.map(
    (slice) => ACCOUNTS_GROUP_FOR_TREASURY_SLICE[slice],
  ),
  "bausparen",
  "membership",
  "other",
  "illiquid",
  "receivables",
  "debts",
] as const;

export type AccountsNetWorthGroup =
  (typeof ACCOUNTS_NET_WORTH_GROUP_ORDER)[number];

export type AccountsNetWorthRingRow = {
  id?: string;
  accountType: string;
  totalValue: number;
  aisRemoteKind?: string | null;
  isActive?: boolean;
  includeInTotal?: boolean;
  yourValue?: number | string | null;
  yourValueBase?: number | null;
  nativeCurrency?: string | null;
  linkedLoanAccountId?: string | null;
  remainingPrincipal?: number | string | null;
  remainingPrincipalBase?: number | null;
  /** AIS statement closing in portfolio base. Sign follows the statement. */
  loanClosingBase?: number | null;
  /** Open balance exists, but no portfolio-base rate was found. */
  receivableFxMissing?: boolean;
  /**
   * Konten already resolved Restschuld. Absent on a non-zero loan means known,
   * so a list Wert still reduces the book.
   */
  loanBalanceKnown?: boolean;
  /** Bookings but no balance: the total leaves the account out. */
  balanceMissing?: unknown;
  name?: string;
};

/** Accounts a total leaves out, and whether anything else is in it. */
export function accountsWithoutBalance(
  rows: readonly AccountsNetWorthRingRow[],
  ring: Pick<AccountsNetWorthRing, "total" | "assetsNet" | "debts">,
): { count: number; name: string; nothingKnown: boolean } | null {
  const missing = rows.filter(
    (row) => row.balanceMissing && row.isActive !== false,
  );
  if (missing.length === 0) return null;
  return {
    count: missing.length,
    name: missing[0]?.name ?? "",
    nothingKnown: ring.total === 0 && ring.assetsNet === 0 && ring.debts === 0,
  };
}

/** One account's FX-converted sleeves from the Übersicht holdings book. */
export type AccountsNetWorthMarketMark = {
  value: number;
  cash: number;
  invested: number;
  /**
   * Bitcoin sleeve inside `invested`. Set by the shared asset-class split.
   * Absent means this mark is still a whole-account figure.
   */
  btc?: number;
  /**
   * BLAKE2b XBT inside `invested`. Absent is zero, so older marks stay 3-way.
   */
  xbt?: number;
};

/**
 * Market leg Übersicht already uses. `marketAum` is portfolioTotalsForRows.
 * Cash and invested are the treasury sleeves `bridgeScopedWealthTotal` reads.
 */
export type AccountsNetWorthMarketBook = {
  marketAum: number;
  cashAum: number;
  investedAum: number;
  btcAum: number;
  marks: Readonly<Record<string, AccountsNetWorthMarketMark>>;
};

export type AccountsNetWorthRingOptions = {
  /** Sachwerte module. Off keeps property out of the Übersicht book. */
  moduleEnabled?: boolean;
  /** Portfolio currency. A foreign Sachwert with no rate stays out of the book. */
  baseCurrency?: string | null;
  statementClosingByAccountId?: Readonly<
    Record<string, number | string | null>
  >;
  /**
   * Captain focus. Used when `marketBook` is set.
   * Without a book the ring stays on the unified registry sum.
   */
  scope?: BridgeNetWorthScope;
  marketBook?: AccountsNetWorthMarketBook;
};

export type AccountsOverviewNetWorth = {
  /** Scoped Übersicht book for these rows. */
  total: number;
  /** Signed Restschuld outside a contributing Sachwert. */
  loanObligation: number;
  /** Loans already inside that equity. */
  absorbedLoanIds: ReadonlySet<string>;
  /** Included Sachwerte equity. 0 when the module is off or nothing contributes. */
  includedNet: number;
  includedCount: number;
  includedIds: readonly string[];
  /** Included loans-given open balance in portfolio base. */
  receivableNet: number;
  /** Visible receivable rows, including closed and excluded ones. */
  receivableCount: number;
};

/** Minimum visual length of a non-zero slice, as a share of the circle. */
export const ACCOUNTS_NET_WORTH_MIN_ARC = 0.025;

/**
 * Gap between adjacent asset arcs, as a share of the circle.
 * Wide enough that rounded caps on the thicker stroke still show air.
 */
export const ACCOUNTS_NET_WORTH_ARC_GAP = 0.045;

const FULL = 1;

export type AccountsNetWorthArc = {
  group: AccountsNetWorthGroup;
  /** Start as a share of the circle, 0 = 12 o'clock, clockwise. */
  start: number;
  /** Visual length as a share of the circle. Never 0 for a drawn arc. */
  length: number;
  /** Full circle drawn as a circle element, not a degenerate 360° path. */
  fullCircle: boolean;
};

export type AccountsNetWorthRingGroup = {
  group: AccountsNetWorthGroup;
  /** Signed group net. Debts are ≤ 0. */
  net: number;
  count: number;
  /**
   * Asset share of gross assets, or |debts| / grossAssets.
   * Null when there is nothing to share (zero group, or debts with no assets).
   */
  share: number | null;
  /**
   * 1-decimal largest-remainder points for a positive asset group.
   * The market triple uses the same order as the bar. Null for debts and
   * non-positive groups.
   */
  pctPoints: number | null;
};

export type AccountsNetWorthRing = {
  groups: AccountsNetWorthRingGroup[];
  /** Σ max(0, asset group net). Ring geometry and shares only. */
  grossAssets: number;
  /**
   * Signed liquid book plus included Sachwerte equity.
   * assetsNet + debts === total.
   */
  assetsNet: number;
  /** Standalone Restschuld (≤ 0). 0 when that obligation is absent. */
  debts: number;
  /**
   * Scoped Übersicht net worth for these rows.
   * Unified is the market book + included equity + standalone Restschuld.
   */
  total: number;
  /** Asset arcs only. Empty when no positive asset group. */
  assetArcs: AccountsNetWorthArc[];
  /** Inner debt arc. Null when there is no debt row or the debt net is 0. */
  debtArc: AccountsNetWorthArc | null;
};

function finiteValue(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function overviewLoanKnown(row: AccountsNetWorthRingRow): boolean {
  if (typeof row.loanBalanceKnown === "boolean") return row.loanBalanceKnown;
  if (
    !isLoanEligibleOther({
      accountType: row.accountType,
      remoteKind: row.aisRemoteKind,
    })
  ) {
    return false;
  }
  return finiteValue(row.totalValue) !== 0;
}

function receivableRingStats(rows: readonly AccountsNetWorthRingRow[]): {
  net: number;
  count: number;
} {
  let net = 0;
  let count = 0;
  for (const row of rows) {
    if (!isReceivableAccountType(row.accountType)) continue;
    if (row.isActive === false) continue;
    count += 1;
    if (row.includeInTotal === false) continue;
    if (row.receivableFxMissing) continue;
    net += finiteValue(row.totalValue);
  }
  return { net, count };
}

/**
 * Same book as Übersicht. `composeBridgeTotals` is market AUM plus included
 * illiquid equity. `bridgeScopedWealthTotal` adds Restschuld that is not
 * already inside a contributing Sachwert, and picks the focus sleeve.
 * A market book replaces the registry sum. It does not change either formula.
 */
export function accountsOverviewNetWorth(input: {
  rows: readonly AccountsNetWorthRingRow[];
  moduleEnabled?: boolean;
  baseCurrency?: string | null;
  statementClosingByAccountId?: Readonly<
    Record<string, number | string | null>
  >;
  scope?: BridgeNetWorthScope;
  marketBook?: AccountsNetWorthMarketBook;
}): AccountsOverviewNetWorth {
  const rows = input.rows.map((row) => ({
    id: row.id ?? "",
    accountType: row.accountType,
    totalValue: finiteValue(row.totalValue),
    isActive: row.isActive,
    includeInTotal: row.includeInTotal,
    yourValue: row.yourValue,
    yourValueBase: row.yourValueBase,
    nativeCurrency: row.nativeCurrency,
    linkedLoanAccountId: row.linkedLoanAccountId,
    remainingPrincipal: row.remainingPrincipal,
    remainingPrincipalBase: row.remainingPrincipalBase,
    loanClosingBase: row.loanClosingBase,
    aisRemoteKind: row.aisRemoteKind,
    loanBalanceKnown: overviewLoanKnown(row),
  }));
  const illiquid = illiquidInventoryStripStats({
    rows,
    moduleEnabled: input.moduleEnabled === true,
    baseCurrency: input.baseCurrency,
    statementClosingByAccountId: input.statementClosingByAccountId,
  });
  const scope: BridgeNetWorthScope = input.marketBook
    ? (input.scope ?? "unified")
    : "unified";
  let marketAum = 0;
  if (input.marketBook) {
    marketAum = finiteValue(input.marketBook.marketAum);
  } else {
    for (const row of rows) {
      if (isIlliquidAccountType(row.accountType)) continue;
      if (isReceivableAccountType(row.accountType)) continue;
      if (
        isLoanEligibleOther({
          accountType: row.accountType,
          remoteKind: row.aisRemoteKind,
        })
      ) {
        continue;
      }
      marketAum += row.totalValue;
    }
  }
  const receivables = receivableRingStats(rows);
  const totals = composeBridgeTotals({
    marketAum,
    illiquidNet: illiquid.includedNet,
    contributingCount: illiquid.includedCount,
    receivableNet: receivables.net,
  });
  const contributingIds = illiquidIdsForLoanAbsorption(
    illiquid.includedIds,
    illiquidFxExcludedHomeIds({
      rows,
      moduleEnabled: input.moduleEnabled === true,
      baseCurrency: input.baseCurrency,
      statementClosingByAccountId: input.statementClosingByAccountId,
    }),
    hiddenIlliquidIdsForLoanAbsorption(rows, input.moduleEnabled === true),
  );
  const obligationRows = rows.map((row) => ({
    id: row.id,
    isActive: row.isActive,
    loanBalanceKnown: row.loanBalanceKnown,
    totalValue: row.totalValue,
    linkedLoanAccountId: row.linkedLoanAccountId,
  }));
  const loanObligation = standaloneLoanObligations(
    obligationRows,
    contributingIds,
  ).total;
  return {
    total: bridgeScopedWealthTotal({
      scope,
      totalWealth: totals.totalWealth,
      cashAum: input.marketBook ? finiteValue(input.marketBook.cashAum) : 0,
      investedAum: input.marketBook
        ? finiteValue(input.marketBook.investedAum)
        : 0,
      loanObligation,
    }),
    loanObligation,
    absorbedLoanIds: loanIdsInsideContributingIlliquid(
      obligationRows,
      contributingIds,
    ),
    includedNet: illiquid.includedNet,
    includedCount: illiquid.includedCount,
    includedIds: illiquid.includedIds,
    receivableNet: receivables.net,
    receivableCount: receivables.count,
  };
}

function debtSliceSkipped(
  row: AccountsNetWorthRingRow,
  absorbedLoanIds: ReadonlySet<string>,
): boolean {
  if (row.isActive === false) return true;
  if (row.id && absorbedLoanIds.has(row.id)) return true;
  // A card balance is always known (synced), never a loan estimate.
  if (row.accountType === "credit_card") return false;
  const value = finiteValue(row.totalValue);
  return !overviewLoanKnown(row) && value !== 0;
}

/**
 * Cooperative share, including a connected host still stored as `other`.
 * A loan check runs first, so a Kredit never lands here.
 */
function isMembershipWealthRow(row: AccountsNetWorthRingRow): boolean {
  if (row.accountType === "membership") return true;
  if (row.accountType !== "other") return false;
  return (row.aisRemoteKind?.trim().toLowerCase() ?? "") === "membership";
}

/**
 * Bauspar stays `bank_cash`. The ring still lifts it out of Bargeld.
 * A loan check wins, so a Kredit is never pulled in here.
 */
function isBausparenWealthRow(row: AccountsNetWorthRingRow): boolean {
  if (
    isLoanEligibleOther({
      accountType: row.accountType,
      remoteKind: row.aisRemoteKind,
    })
  ) {
    return false;
  }
  if ((row.aisRemoteKind?.trim().toLowerCase() ?? "") !== "bausparen") {
    return false;
  }
  return row.accountType === "bank_cash" || row.accountType === "other";
}

/**
 * Page group for one registry row.
 * `null` for illiquid rows — the ring adds one Sachwerte group from included equity.
 * Unknown non-illiquid types join `other`.
 */
export function accountsNetWorthGroupForRow(
  row: AccountsNetWorthRingRow,
): AccountsNetWorthGroup | null {
  if (
    isLoanEligibleOther({
      accountType: row.accountType,
      remoteKind: row.aisRemoteKind,
    })
  ) {
    return "debts";
  }
  if (isMembershipWealthRow(row)) return "membership";
  if (isBausparenWealthRow(row)) return "bausparen";
  switch (row.accountType) {
    // Cards are a liability, never cash.
    case "credit_card":
      return "debts";
    case "bank_cash":
      return "cash";
    case "bank_portfolio":
      return "investments";
    case "btc_wallet":
    case "btc_exchange":
      return "bitcoin";
    case "other":
      return "other";
    default:
      if (isReceivableAccountType(row.accountType)) return null;
      return isIlliquidAccountType(row.accountType) ? null : "other";
  }
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= FULL) return FULL;
  return value;
}

/**
 * Asset arcs: length ∝ max(0, groupNet) / grossAssets, then a minimum visual
 * length and a constant gap. One arc is a full circle with no gap.
 * Sum of lengths + gaps stays ≤ 1.
 */
function buildAssetArcs(
  positive: readonly { group: AccountsNetWorthGroup; net: number }[],
  grossAssets: number,
): AccountsNetWorthArc[] {
  if (positive.length === 0 || grossAssets <= 0) return [];

  if (positive.length === 1) {
    return [
      {
        group: positive[0]?.group ?? "cash",
        start: treasuryRingStartShare(),
        length: FULL,
        fullCircle: true,
      },
    ];
  }

  const gapCount = positive.length;
  const gapBudget = gapCount * ACCOUNTS_NET_WORTH_ARC_GAP;
  const usable = Math.max(0, FULL - gapBudget);
  const raw = positive.map((item) => ({
    group: item.group,
    trueShare: item.net / grossAssets,
    length: (item.net / grossAssets) * usable,
  }));

  const boosted = raw.map((item) => ({
    ...item,
    length: Math.max(item.length, ACCOUNTS_NET_WORTH_MIN_ARC),
  }));
  let sum = boosted.reduce((total, item) => total + item.length, 0);

  if (sum > usable) {
    const flexible = boosted.filter(
      (item) => item.trueShare * usable > ACCOUNTS_NET_WORTH_MIN_ARC,
    );
    const locked =
      boosted.filter(
        (item) => item.trueShare * usable <= ACCOUNTS_NET_WORTH_MIN_ARC,
      ).length * ACCOUNTS_NET_WORTH_MIN_ARC;
    const room = Math.max(0, usable - locked);
    const flexTrue = flexible.reduce(
      (total, item) => total + item.trueShare,
      0,
    );
    for (const item of boosted) {
      if (item.trueShare * usable <= ACCOUNTS_NET_WORTH_MIN_ARC) {
        item.length = ACCOUNTS_NET_WORTH_MIN_ARC;
        continue;
      }
      item.length =
        flexTrue > 0
          ? (item.trueShare / flexTrue) * room
          : room / flexible.length;
    }
    sum = boosted.reduce((total, item) => total + item.length, 0);
  }

  if (sum > usable && sum > 0) {
    const scale = usable / sum;
    for (const item of boosted) item.length *= scale;
  }

  let cursor = treasuryRingStartShare();
  return boosted.map((item) => {
    const length = clamp01(item.length);
    const arc: AccountsNetWorthArc = {
      group: item.group,
      start: cursor,
      length,
      fullCircle: false,
    };
    cursor += length + ACCOUNTS_NET_WORTH_ARC_GAP;
    return arc;
  });
}

function buildDebtArc(
  debts: number,
  grossAssets: number,
): AccountsNetWorthArc | null {
  const magnitude = Math.abs(debts);
  if (magnitude <= 0) return null;
  const start = treasuryRingStartShare();
  if (grossAssets <= 0) {
    return {
      group: "debts",
      start,
      length: FULL,
      fullCircle: true,
    };
  }
  const length = clamp01(magnitude / grossAssets);
  if (length <= 0) return null;
  return {
    group: "debts",
    start,
    length,
    fullCircle: length >= FULL,
  };
}

const MARKET_GROUPS = [
  "cash",
  "investments",
  "bitcoin",
  "xbt",
  "other",
] as const;

function markForRow(
  book: AccountsNetWorthMarketBook | undefined,
  id: string | undefined,
): AccountsNetWorthMarketMark | null {
  if (!book || !id) return null;
  return book.marks[id] ?? null;
}

function splitMarkSleeves(mark: AccountsNetWorthMarketMark): {
  cash: number;
  securities: number;
  bitcoin: number;
  xbt: number;
} | null {
  if (typeof mark.btc !== "number" || !Number.isFinite(mark.btc)) return null;
  const bitcoin = finiteValue(mark.btc);
  const xbt = finiteValue(mark.xbt ?? 0);
  return {
    cash: finiteValue(mark.cash),
    securities: finiteValue(mark.invested) - bitcoin - xbt,
    bitcoin,
    xbt,
  };
}

function addGroupAmount(
  nets: Map<AccountsNetWorthGroup, number>,
  counts: Map<AccountsNetWorthGroup, number>,
  group: AccountsNetWorthGroup,
  amount: number,
) {
  if (!Number.isFinite(amount) || amount === 0) return;
  nets.set(group, (nets.get(group) ?? 0) + amount);
  counts.set(group, (counts.get(group) ?? 0) + 1);
}

/**
 * Asset-class sleeves when the mark carries `btc`. Returns false when the
 * mark is still a whole-account figure and the caller should use account type.
 */
function applyClassifiedMark(
  row: AccountsNetWorthRingRow,
  mark: AccountsNetWorthMarketMark,
  nets: Map<AccountsNetWorthGroup, number>,
  counts: Map<AccountsNetWorthGroup, number>,
  mode: "unified" | "portfolio",
): boolean {
  // A share is stored as its currency, which the treasury split calls cash.
  // The whole mark stays on Mitgliedschaft. The headline total is unchanged.
  if (isMembershipWealthRow(row)) {
    addGroupAmount(nets, counts, "membership", finiteValue(mark.value));
    return true;
  }
  if (isBausparenWealthRow(row)) {
    addGroupAmount(nets, counts, "bausparen", finiteValue(mark.value));
    return true;
  }
  const sleeves = splitMarkSleeves(mark);
  if (!sleeves) return false;
  if (mode === "portfolio") {
    addGroupAmount(nets, counts, "investments", sleeves.securities);
    addGroupAmount(nets, counts, "bitcoin", sleeves.bitcoin);
    addGroupAmount(nets, counts, "xbt", sleeves.xbt);
    return true;
  }
  addGroupAmount(nets, counts, "cash", sleeves.cash);
  addGroupAmount(nets, counts, "investments", sleeves.securities);
  addGroupAmount(nets, counts, "bitcoin", sleeves.bitcoin);
  addGroupAmount(nets, counts, "xbt", sleeves.xbt);
  const leftover =
    finiteValue(mark.value) -
    (sleeves.cash + sleeves.securities + sleeves.bitcoin + sleeves.xbt);
  if (Math.abs(leftover) > 1e-6) {
    const host = accountsNetWorthGroupForRow(row);
    const group = host === "other" || host == null ? "other" : host;
    if (group !== "debts") addGroupAmount(nets, counts, group, leftover);
  }
  return true;
}

function withAllocationPercents(
  groups: readonly AccountsNetWorthRingGroup[],
): AccountsNetWorthRingGroup[] {
  const positive = groups.filter(
    (group) => group.group !== "debts" && group.net > 0,
  );
  const byGroup = new Map<AccountsNetWorthGroup, number>();
  const marketOnly =
    positive.length > 0 &&
    positive.every(
      (group) =>
        group.group === "cash" ||
        group.group === "investments" ||
        group.group === "bitcoin" ||
        group.group === "xbt",
    );
  if (marketOnly) {
    const xbtNet = groups.find((group) => group.group === "xbt")?.net ?? 0;
    const pct = allocationBucketPercents({
      securities:
        groups.find((group) => group.group === "investments")?.net ?? 0,
      cash: groups.find((group) => group.group === "cash")?.net ?? 0,
      bitcoin: groups.find((group) => group.group === "bitcoin")?.net ?? 0,
      ...(xbtNet > 0 ? { xbt: xbtNet } : {}),
    });
    byGroup.set("investments", pct.securitiesPct);
    byGroup.set("cash", pct.cashPct);
    byGroup.set("bitcoin", pct.bitcoinPct);
    if (xbtNet > 0) byGroup.set("xbt", pct.xbtPct);
  } else {
    const points = largestRemainderPercents(positive.map((group) => group.net));
    positive.forEach((group, index) => {
      byGroup.set(group.group, points[index] ?? 0);
    });
  }
  return groups.map((group) => ({
    ...group,
    pctPoints:
      group.group === "debts" || group.net <= 0
        ? null
        : (byGroup.get(group.group) ?? null),
  }));
}

/** Put the FX remainder on the largest market group so the legend sums to that book. */
function foldMarketGap(
  nets: Map<AccountsNetWorthGroup, number>,
  counts: Map<AccountsNetWorthGroup, number>,
  marketAum: number,
) {
  let sum = 0;
  for (const group of MARKET_GROUPS) sum += nets.get(group) ?? 0;
  // The share is already inside marketAum. Count it so the remainder stays on the market sleeves.
  sum += nets.get("membership") ?? 0;
  sum += nets.get("bausparen") ?? 0;
  const gap = marketAum - sum;
  if (!Number.isFinite(gap) || Math.abs(gap) <= 1e-8) return;
  let host: AccountsNetWorthGroup | null = null;
  for (const group of [
    "investments",
    "cash",
    "bitcoin",
    "xbt",
    "other",
  ] as const) {
    if ((counts.get(group) ?? 0) <= 0) continue;
    if (
      host == null ||
      Math.abs(nets.get(group) ?? 0) > Math.abs(nets.get(host) ?? 0)
    ) {
      host = group;
    }
  }
  if (host == null) {
    nets.set("other", gap);
    counts.set("other", 1);
    return;
  }
  nets.set(host, (nets.get(host) ?? 0) + gap);
}

function countDebtRows(
  rows: readonly AccountsNetWorthRingRow[],
  absorbedLoanIds: ReadonlySet<string>,
  nets: Map<AccountsNetWorthGroup, number>,
  counts: Map<AccountsNetWorthGroup, number>,
) {
  for (const row of rows) {
    if (accountsNetWorthGroupForRow(row) !== "debts") continue;
    if (debtSliceSkipped(row, absorbedLoanIds)) continue;
    nets.set("debts", (nets.get("debts") ?? 0) + finiteValue(row.totalValue));
    counts.set("debts", (counts.get("debts") ?? 0) + 1);
  }
}

export function buildAccountsNetWorthRing(
  rows: readonly AccountsNetWorthRingRow[],
  options?: AccountsNetWorthRingOptions,
): AccountsNetWorthRing {
  const scope: BridgeNetWorthScope = options?.marketBook
    ? (options.scope ?? "unified")
    : "unified";
  const overview = accountsOverviewNetWorth({
    rows,
    moduleEnabled: options?.moduleEnabled,
    baseCurrency: options?.baseCurrency,
    statementClosingByAccountId: options?.statementClosingByAccountId,
    scope,
    marketBook: options?.marketBook,
  });
  const book = options?.marketBook;
  const nets = new Map<AccountsNetWorthGroup, number>();
  const counts = new Map<AccountsNetWorthGroup, number>();

  if (book && scope === "household") {
    let cashCount = 0;
    let membershipNet = 0;
    let membershipCount = 0;
    let bausparenNet = 0;
    let bausparenCount = 0;
    let cardNet = 0;
    for (const row of rows) {
      const mark = markForRow(book, row.id);
      if (!mark) continue;
      if (isMembershipWealthRow(row)) {
        const amount = finiteValue(mark.cash);
        if (amount === 0) continue;
        membershipNet += amount;
        membershipCount += 1;
        continue;
      }
      if (isBausparenWealthRow(row)) {
        const amount = finiteValue(mark.cash);
        if (amount === 0) continue;
        bausparenNet += amount;
        bausparenCount += 1;
        continue;
      }
      // Cards are debts (countDebtRows below), never part of the cash arc.
      if (row.accountType === "credit_card") {
        cardNet += finiteValue(mark.cash);
        continue;
      }
      if (mark.cash !== 0) cashCount += 1;
    }
    const cashAum =
      finiteValue(book.cashAum) - membershipNet - bausparenNet - cardNet;
    if (cashCount > 0 || cashAum !== 0) {
      nets.set("cash", cashAum);
      counts.set("cash", Math.max(cashCount, 1));
    }
    if (bausparenCount > 0) {
      nets.set("bausparen", bausparenNet);
      counts.set("bausparen", bausparenCount);
    }
    if (membershipCount > 0) {
      nets.set("membership", membershipNet);
      counts.set("membership", membershipCount);
    }
    countDebtRows(rows, overview.absorbedLoanIds, nets, counts);
  } else if (book && scope === "portfolio") {
    for (const row of rows) {
      const group = accountsNetWorthGroupForRow(row);
      if (!group || group === "debts") continue;
      const mark = markForRow(book, row.id);
      if (!mark || mark.invested === 0) continue;
      if (applyClassifiedMark(row, mark, nets, counts, "portfolio")) continue;
      nets.set(group, (nets.get(group) ?? 0) + mark.invested);
      counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    foldMarketGap(nets, counts, finiteValue(book.investedAum));
  } else {
    for (const row of rows) {
      const group = accountsNetWorthGroupForRow(row);
      if (!group || group === "debts") continue;
      if (book) {
        const mark = markForRow(book, row.id);
        if (!mark) continue;
        if (applyClassifiedMark(row, mark, nets, counts, "unified")) continue;
        nets.set(group, (nets.get(group) ?? 0) + mark.value);
        counts.set(group, (counts.get(group) ?? 0) + 1);
        continue;
      }
      const value = finiteValue(row.totalValue);
      if ((group === "membership" || group === "bausparen") && value === 0) {
        continue;
      }
      nets.set(group, (nets.get(group) ?? 0) + value);
      counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    if (overview.includedCount > 0) {
      nets.set("illiquid", overview.includedNet);
      counts.set("illiquid", overview.includedCount);
    }
    if (book) foldMarketGap(nets, counts, finiteValue(book.marketAum));
    if (overview.receivableCount > 0) {
      nets.set("receivables", overview.receivableNet);
      counts.set("receivables", overview.receivableCount);
    }
    countDebtRows(rows, overview.absorbedLoanIds, nets, counts);
  }

  const present = ACCOUNTS_NET_WORTH_GROUP_ORDER.filter(
    (group) => (counts.get(group) ?? 0) > 0,
  );

  let grossAssets = 0;
  for (const group of present) {
    if (group === "debts") continue;
    grossAssets += Math.max(0, nets.get(group) ?? 0);
  }
  if (!Number.isFinite(grossAssets)) grossAssets = 0;

  // Cards are debts too: same rows as the debts group.
  const cardDebts = rows
    .filter(
      (row) => row.accountType === "credit_card" && row.isActive !== false,
    )
    .reduce((sum, row) => sum + finiteValue(row.totalValue), 0);
  const debts = scope === "portfolio" ? 0 : overview.loanObligation + cardDebts;
  const total = overview.total;
  const assetsNet = total - debts;

  const groups = withAllocationPercents(
    present.map((group) => {
      const net = nets.get(group) ?? 0;
      const count = counts.get(group) ?? 0;
      let share: number | null = null;
      if (group === "debts") {
        if (grossAssets > 0 && net < 0) share = Math.abs(net) / grossAssets;
      } else if (net > 0 && grossAssets > 0) {
        share = net / grossAssets;
      }
      if (share != null && !Number.isFinite(share)) share = null;
      return { group, net, count, share, pctPoints: null };
    }),
  );

  const positive = groups.filter(
    (group) => group.group !== "debts" && group.net > 0,
  );
  const assetArcs = buildAssetArcs(positive, grossAssets);
  const debtArc = present.includes("debts")
    ? buildDebtArc(debts, grossAssets)
    : null;

  return {
    groups,
    grossAssets,
    assetsNet,
    debts,
    total,
    assetArcs,
    debtArc,
  };
}

export function filterAccountsByRingGroup<T extends AccountsNetWorthRingRow>(
  rows: readonly T[],
  group: AccountsNetWorthGroup | null,
  options?: {
    includedIds?: ReadonlySet<string>;
    scope?: BridgeNetWorthScope;
    marks?: AccountsNetWorthMarketBook["marks"];
  },
): T[] {
  if (group == null) return [...rows];
  if (group === "receivables") {
    return rows.filter((row) => isReceivableAccountType(row.accountType));
  }
  if (group === "illiquid") {
    if (options?.includedIds) {
      return rows.filter(
        (row) => row.id != null && options.includedIds?.has(row.id),
      );
    }
    return rows.filter((row) => isIlliquidAccountType(row.accountType));
  }
  if (options?.scope === "household" && group === "cash" && options.marks) {
    return rows.filter((row) => {
      if (!row.id || isMembershipWealthRow(row) || isBausparenWealthRow(row)) {
        return false;
      }
      return (options.marks?.[row.id]?.cash ?? 0) !== 0;
    });
  }
  if (
    options?.scope === "portfolio" &&
    options.marks &&
    (group === "investments" || group === "bitcoin" || group === "xbt")
  ) {
    return rows.filter((row) => {
      const sleeve = sleeveGroupMatch(row, group, options.marks);
      if (sleeve != null) return sleeve;
      if (accountsNetWorthGroupForRow(row) !== group) return false;
      if (!row.id) return false;
      return (options.marks?.[row.id]?.invested ?? 0) !== 0;
    });
  }
  return rows.filter((row) => {
    const sleeve = sleeveGroupMatch(row, group, options?.marks);
    if (sleeve != null) return sleeve;
    return accountsNetWorthGroupForRow(row) === group;
  });
}

function sleeveGroupMatch(
  row: AccountsNetWorthRingRow,
  group: AccountsNetWorthGroup,
  marks: AccountsNetWorthMarketBook["marks"] | undefined,
): boolean | null {
  if (!marks || !row.id) return null;
  if (
    group !== "cash" &&
    group !== "investments" &&
    group !== "bitcoin" &&
    group !== "xbt"
  ) {
    return null;
  }
  if (isMembershipWealthRow(row) || isBausparenWealthRow(row)) return false;
  const mark = marks[row.id];
  if (!mark || typeof mark.btc !== "number" || !Number.isFinite(mark.btc)) {
    return null;
  }
  const xbt = finiteValue(mark.xbt ?? 0);
  if (group === "cash") return finiteValue(mark.cash) !== 0;
  if (group === "bitcoin") return finiteValue(mark.btc) !== 0;
  if (group === "xbt") return xbt !== 0;
  return finiteValue(mark.invested) - finiteValue(mark.btc) - xbt !== 0;
}

export function toggleRingGroup(
  current: AccountsNetWorthGroup | null,
  next: AccountsNetWorthGroup,
): AccountsNetWorthGroup | null {
  return current === next ? null : next;
}
