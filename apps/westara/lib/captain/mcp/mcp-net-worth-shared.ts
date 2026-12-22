/**
 * Public `get_net_worth`.
 *
 * The total is the Konten ring for the accounts this token may see.
 * Partner-private accounts are removed before the ring, so their amounts
 * are in no total. A name is not returned. Loans stay a signed amount.
 * Real estate is home and land. The other Sachwerte stay on their own line.
 *
 * Card A adds scope / slices / omitted / netPublishable while keeping the
 * legacy currency, numeric net, byType, balanceIncomplete and preferenceNote.
 */

import {
  type AccountsNetWorthGroup,
  type AccountsNetWorthMarketBook,
  type AccountsNetWorthMarketMark,
  type AccountsNetWorthRingRow,
  buildAccountsNetWorthRing,
} from "@/lib/captain/accounts/accounts-net-worth-ring-shared";
import { illiquidInventoryStripStats } from "@/lib/captain/accounts/illiquid-net-shared";
import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";
import type { BridgeNetWorthScope } from "@/lib/captain/bridge/family-wealth-shared";
import { roundMcpAmount } from "@/lib/captain/mcp/mcp-art9-mask-shared";
import type { McpIlliquidCategory } from "@/lib/captain/mcp/mcp-illiquid-shared";

export const MCP_NET_WORTH_OFF_NOTE =
  "Illiquid assets are turned off in the app, so real estate and Sachwerte are not in this total.";

export const MCP_NET_WORTH_OFF_NOTE_DE =
  "Sachwerte sind in der App aus. Immobilien und Sachwerte stehen in dieser Summe nicht.";

export type McpNetWorthType =
  | "cash"
  | "holdings"
  | "real_estate"
  | "sachwerte"
  | "other"
  | "loans";

export type McpNetWorthRow = AccountsNetWorthRingRow & {
  id: string;
  /** Set for a Sachwert. Home and land are real estate. */
  illiquidCategory?: McpIlliquidCategory | null;
  /** Physical-cash Portemonnaie already counted by the ring. */
  isPortemonnaie?: boolean;
  /** Statement book / Fonds account. */
  statementBook?: boolean;
};

export type McpNetWorthSlice = {
  type: McpNetWorthType;
  amount: number;
};

export type McpNetWorthSliceKey =
  | "bankCash"
  | "cashWallets"
  | "holdings"
  | "bitcoinBtc"
  | "bitcoinXbt"
  | "realEstate"
  | "sachwerte"
  | "statementBooks"
  | "loans"
  | "other";

export const MCP_NET_WORTH_SLICE_KEYS: readonly McpNetWorthSliceKey[] = [
  "bankCash",
  "cashWallets",
  "holdings",
  "bitcoinBtc",
  "bitcoinXbt",
  "realEstate",
  "sachwerte",
  "statementBooks",
  "loans",
  "other",
] as const;

export type McpNetWorthSlices = Record<McpNetWorthSliceKey, number>;

export type McpNetWorthOmittedReason =
  | "partner_private_excluded"
  | "focus_filter_applied"
  | "focus_unavailable"
  | "scope_not_granted"
  | "preference_disabled"
  | "not_in_total"
  | "valuation_unavailable"
  | "classification_unavailable";

export type McpNetWorthOmitted = {
  reason: McpNetWorthOmittedReason;
  slices: McpNetWorthSliceKey[];
};

export type McpNetWorthPage = {
  /** Home currency. */
  currency: string;
  /** Assets minus loans, the same total the Konten ring shows. */
  net: number;
  byType: McpNetWorthSlice[];
  /**
   * True when a slice could not be placed without changing the ring total.
   * `net` stays the ring total.
   */
  balanceIncomplete: boolean;
  preferenceNote: string | null;
  /** Effective scope used by the ring calculator. */
  scope: BridgeNetWorthScope;
  /** Captain's normalized saved app focus for this call. */
  requestedScope: BridgeNetWorthScope;
  /** Ten named non-overlapping slices in wire order. */
  slices: McpNetWorthSlices;
  /** Policy/coverage explanation; never an inventory of hidden records. */
  omitted: McpNetWorthOmitted[];
  /** Exactly `!balanceIncomplete`. */
  netPublishable: boolean;
};

const HOLDINGS: readonly AccountsNetWorthGroup[] = [
  "investments",
  "bitcoin",
  "xbt",
];
const OTHER: readonly AccountsNetWorthGroup[] = [
  "bausparen",
  "membership",
  "receivables",
  "other",
];

const OMITTED_REASON_ORDER: readonly McpNetWorthOmittedReason[] = [
  "partner_private_excluded",
  "focus_filter_applied",
  "focus_unavailable",
  "scope_not_granted",
  "preference_disabled",
  "not_in_total",
  "valuation_unavailable",
  "classification_unavailable",
];

function money(value: number): number {
  return roundMcpAmount(Number.isFinite(value) ? value : 0);
}

function groupAmount(
  groups: ReadonlyMap<AccountsNetWorthGroup, number>,
  names: readonly AccountsNetWorthGroup[],
): number {
  let sum = 0;
  for (const name of names) sum += groups.get(name) ?? 0;
  return sum;
}

function isRealEstate(row: McpNetWorthRow): boolean {
  return row.illiquidCategory === "home" || row.illiquidCategory === "land";
}

function finiteMark(value: number | null | undefined): number {
  return Number.isFinite(value) ? (value ?? 0) : 0;
}

function sortOmitted(entries: McpNetWorthOmitted[]): McpNetWorthOmitted[] {
  const rank = new Map(OMITTED_REASON_ORDER.map((reason, i) => [reason, i]));
  return [...entries].sort(
    (a, b) => (rank.get(a.reason) ?? 99) - (rank.get(b.reason) ?? 99),
  );
}

function dedupeSliceKeys(
  keys: readonly McpNetWorthSliceKey[],
): McpNetWorthSliceKey[] {
  const seen = new Set<McpNetWorthSliceKey>();
  const out: McpNetWorthSliceKey[] = [];
  for (const key of MCP_NET_WORTH_SLICE_KEYS) {
    if (keys.includes(key) && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

/**
 * Market book limited to accounts this token may see.
 *
 * Sleeve totals are recomputed from those marks. An unfiltered `marketAum`
 * would let `foldMarketGap` push a partner account into a visible slice.
 */
export function mcpVisibleMarketBook(
  book: AccountsNetWorthMarketBook,
  visibleIds: ReadonlySet<string>,
): AccountsNetWorthMarketBook {
  const marks: Record<string, AccountsNetWorthMarketMark> = {};
  let marketAum = 0;
  let cashAum = 0;
  let investedAum = 0;
  let btcAum = 0;
  for (const [id, mark] of Object.entries(book.marks)) {
    if (!visibleIds.has(id)) continue;
    marks[id] = mark;
    marketAum += finiteMark(mark.value);
    cashAum += finiteMark(mark.cash);
    investedAum += finiteMark(mark.invested);
    btcAum += finiteMark(mark.btc);
  }
  return { marketAum, cashAum, investedAum, btcAum, marks };
}

/**
 * Ring total plus the issue's types. `loans` is signed, the same way the
 * ring stores debt. The slices add up to `net`.
 */
export function projectMcpNetWorth(input: {
  rows: readonly McpNetWorthRow[];
  moduleEnabled: boolean;
  currency: string;
  locale?: string | null;
  /** Same focus the Konten ring uses. Absent stays on the unified book. */
  scope?: BridgeNetWorthScope;
  /** Already limited to the visible accounts. */
  marketBook?: AccountsNetWorthMarketBook;
  statementClosingByAccountId?: Readonly<
    Record<string, number | string | null>
  >;
}): McpNetWorthPage {
  const currency = input.currency.trim().toUpperCase() || "EUR";
  const requestedScope: BridgeNetWorthScope = input.scope ?? "unified";
  const marketBookPresent = input.marketBook != null;
  // Mirror buildAccountsNetWorthRing: without a market book the calculator
  // falls back to the unified registry sum.
  const scope: BridgeNetWorthScope = marketBookPresent
    ? requestedScope
    : "unified";
  const focusUnavailable = !marketBookPresent && requestedScope !== "unified";

  const ring = buildAccountsNetWorthRing(input.rows, {
    moduleEnabled: input.moduleEnabled,
    baseCurrency: currency,
    scope,
    marketBook: input.marketBook,
    statementClosingByAccountId: input.statementClosingByAccountId,
  });
  const groups = new Map(
    ring.groups.map((group) => [group.group, group.net] as const),
  );
  const realEstate = illiquidInventoryStripStats({
    rows: input.rows.filter(isRealEstate),
    loanRows: input.rows,
    moduleEnabled: input.moduleEnabled,
    baseCurrency: currency,
    statementClosingByAccountId: input.statementClosingByAccountId,
  }).includedNet;
  const sachwerte = illiquidInventoryStripStats({
    rows: input.rows.filter(
      (row) => isIlliquidAccountType(row.accountType) && !isRealEstate(row),
    ),
    loanRows: input.rows,
    moduleEnabled: input.moduleEnabled,
    baseCurrency: currency,
    statementClosingByAccountId: input.statementClosingByAccountId,
  }).includedNet;
  const illiquidOnRing = groups.get("illiquid") ?? 0;
  const splitMatches =
    Math.abs(realEstate + sachwerte - illiquidOnRing) <= 0.02;
  const byType: McpNetWorthSlice[] = [
    { type: "cash", amount: money(groupAmount(groups, ["cash"])) },
    { type: "holdings", amount: money(groupAmount(groups, HOLDINGS)) },
    {
      type: "real_estate",
      amount: money(splitMatches ? realEstate : 0),
    },
    {
      type: "sachwerte",
      amount: money(splitMatches ? sachwerte : illiquidOnRing),
    },
    { type: "other", amount: money(groupAmount(groups, OTHER)) },
    { type: "loans", amount: money(ring.debts) },
  ];
  const summed = byType.reduce((sum, slice) => sum + slice.amount, 0);
  const net = money(ring.total);

  // --- Card A ten-slice partition (additive; does not rewrite byType) ---
  const cashTotal = groupAmount(groups, ["cash"]);
  let cashWallets = 0;
  let statementBooks = 0;
  for (const row of input.rows) {
    if (row.isActive === false) continue;
    if (row.isPortemonnaie) {
      const mark = input.marketBook?.marks[row.id];
      const amount = mark ? finiteMark(mark.cash) : finiteMark(row.totalValue);
      if (Number.isFinite(amount)) cashWallets += amount;
    }
    if (row.statementBook) {
      const mark = input.marketBook?.marks[row.id];
      // Statement books are excluded from market marks in the bridge loader;
      // fall back to the registry total when the mark is absent.
      const amount = mark
        ? finiteMark(mark.invested || mark.value)
        : finiteMark(row.totalValue);
      if (Number.isFinite(amount) && amount !== 0) statementBooks += amount;
    }
  }
  // Cash wallets counted above may exceed the cash sleeve when a wallet is
  // not in the selected ring; never raise cash beyond the ring cash group.
  cashWallets = Math.min(Math.max(0, cashWallets), Math.max(0, cashTotal));
  const bankCash = cashTotal - cashWallets;
  const bitcoinBtc = groupAmount(groups, ["bitcoin"]);
  const bitcoinXbt = groupAmount(groups, ["xbt"]);
  const investments = groupAmount(groups, ["investments"]);
  // Statement-book contribution takes its own slice before holdings.
  const holdingsRaw = investments - statementBooks;
  const holdings = holdingsRaw;
  const other = groupAmount(groups, OTHER);
  const loans = ring.debts;
  const realEstateSlice = splitMatches ? realEstate : 0;
  const sachwerteSlice = splitMatches ? sachwerte : illiquidOnRing;

  const slices: McpNetWorthSlices = {
    bankCash: money(bankCash),
    cashWallets: money(cashWallets),
    holdings: money(holdings),
    bitcoinBtc: money(bitcoinBtc),
    bitcoinXbt: money(bitcoinXbt),
    realEstate: money(realEstateSlice),
    sachwerte: money(sachwerteSlice),
    statementBooks: money(statementBooks),
    loans: money(loans),
    other: money(other),
  };

  const sliceSum = MCP_NET_WORTH_SLICE_KEYS.reduce(
    (sum, key) => sum + slices[key],
    0,
  );
  const sliceGap = Math.abs(money(sliceSum) - net) > 0.05;
  const legacyGap = Math.abs(summed - net) > 0.05;
  const classificationUnavailable =
    sliceGap || (!splitMatches && illiquidOnRing !== 0);

  const omitted: McpNetWorthOmitted[] = [
    { reason: "partner_private_excluded", slices: [] },
  ];
  if (scope === "household" || scope === "portfolio") {
    omitted.push({ reason: "focus_filter_applied", slices: [] });
  }
  if (focusUnavailable) {
    omitted.push({ reason: "focus_unavailable", slices: [] });
  }
  if (!input.moduleEnabled) {
    omitted.push({
      reason: "preference_disabled",
      slices: ["realEstate", "sachwerte"],
    });
  }
  if (classificationUnavailable) {
    omitted.push({
      reason: "classification_unavailable",
      slices: dedupeSliceKeys(
        sliceGap
          ? MCP_NET_WORTH_SLICE_KEYS.filter((key) => key !== "loans")
          : ["realEstate", "sachwerte"],
      ),
    });
  }

  const coverageIncomplete =
    focusUnavailable ||
    !input.moduleEnabled ||
    classificationUnavailable ||
    legacyGap;

  const balanceIncomplete = legacyGap || coverageIncomplete;

  return {
    currency: /^[A-Z]{3}$/.test(currency) ? currency : "EUR",
    net,
    byType,
    balanceIncomplete,
    preferenceNote: input.moduleEnabled
      ? null
      : input.locale?.toLowerCase().startsWith("de")
        ? MCP_NET_WORTH_OFF_NOTE_DE
        : MCP_NET_WORTH_OFF_NOTE,
    scope,
    requestedScope,
    slices,
    omitted: sortOmitted(omitted),
    netPublishable: !balanceIncomplete,
  };
}
