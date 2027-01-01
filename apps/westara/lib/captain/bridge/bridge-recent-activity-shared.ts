/**
 * Übersicht “recent activity” — mix Ist (Actuals) + Logbook into a short glance.
 * Pure: no DB. Hide the card when `rows` is empty.
 */

import { formatBridgeTradeInstrument } from "@/lib/captain/bridge/bridge-trade-display-shared";
import {
  displayCfdBookSymbol,
  isBtcSymbol,
} from "@/lib/captain/bridge/treasury-shared";
import { isCashWithdrawalSplitSource } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { BUDGET_TRANSACTIONS_INBOX_ID } from "@/lib/captain/budget/budget-category-summary-shared";
import { budgetInboxPayeeDisplay } from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import { budgetSpendBookingHref } from "@/lib/captain/budget/budget-period-shared";
import { withBudgetSpendView } from "@/lib/captain/budget/budget-spend-view-shared";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";
import {
  logbookRowIsBtcWatchReconcile,
  logbookRowIsDepotSnapshot,
} from "@/lib/captain/reports/logbook-row-shared";
import { buildLogbookTransactionHref } from "@/lib/captain/reports/logbook-table-shared";
import {
  type HouseholdPersonFilter,
  serializeHouseholdPersonFilter,
  withHouseholdPersonQuery,
} from "@/lib/household/ledger-scope-shared";

export const BRIDGE_RECENT_ACTIVITY_LIMIT = 5;

/** Desktop Letzte Transaktionen fills the card with one more row than bookings. */
export const BRIDGE_RECENT_TRADES_LIMIT = 6;

/** Newest source rows considered before the mix (enough to fill 5–6 trades even past transfer dust). */
export const BRIDGE_RECENT_ACTIVITY_SOURCE_LIMIT = 25;

export const BRIDGE_RECENT_ACTIVITY_LOGBOOK_TYPES = [
  "buy",
  "sell",
  "dividend",
  "transfer_in",
  "transfer_out",
  "fee",
] as const;

export type BridgeRecentActivityLogbookType =
  (typeof BRIDGE_RECENT_ACTIVITY_LOGBOOK_TYPES)[number];

export type BridgeRecentActivityKind = "actuals" | "logbook";

export type BridgeRecentActivityRow = {
  id: string;
  kind: BridgeRecentActivityKind;
  date: string;
  /** ISO timestamp or date+id — newer first when the day matches. */
  sortAt: string;
  title: string;
  /** Stored logbook symbol. Null on Ist. Display uses `displayTicker`. */
  symbol: string | null;
  /** Stored instrument name. Null on Ist. */
  instrumentName: string | null;
  /** Ticker with session and venue suffixes removed. Null on Ist. */
  displayTicker: string | null;
  /** Short clean name from the Allokation helper. Null when it repeats the ticker. */
  displayName: string | null;
  /** Stored quantity. Null on Ist. */
  quantity: number | null;
  /** Stored unit price. Null on Ist. */
  unitPrice: number | null;
  /** Trade currency for the unit price. Null on Ist. */
  tradeCurrency: string | null;
  /** Actuals category (stored) or logbook type id. */
  detail: string;
  /** Konto nickname when resolvable — never a raw id. */
  accountName: string | null;
  /** Household member initials when the booking owner is known. */
  personInitials: string | null;
  /** Quiet given name for the avatar tooltip (with account). */
  personLabel: string | null;
  /** Signed portfolio-base cash effect. */
  amount: number;
  /** Booking / logbook id without the kind prefix. */
  sourceId: string;
  /** Named-link target — opens that booking or logbook row. */
  href: string;
};

export const BRIDGE_RECENT_TRADE_EXECUTION_TYPES = [
  "buy",
  "sell",
  "dividend",
] as const;

const TRADE_EXECUTION_TYPE_SET = new Set<string>(
  BRIDGE_RECENT_TRADE_EXECUTION_TYPES,
);

/** True for capital executions (buy, sell, dividend) — excludes transfer dust and fees. */
export function isBridgeTradeExecutionType(type: string): boolean {
  return TRADE_EXECUTION_TYPE_SET.has(type);
}

export type BridgeRecentTradesFilter = "trades" | "all";

export const BRIDGE_RECENT_TRADES_FILTER_DEFAULT: BridgeRecentTradesFilter =
  "trades";

const BRIDGE_RECENT_TRADES_FILTER_STORAGE_KEY =
  "captain.bridge.recentTrades.filter";
const BRIDGE_RECENT_TRADES_FILTER_CHANGE_EVENT =
  "captain-bridge-recent-trades-filter-change";

export function parseBridgeRecentTradesFilter(
  value: string | null | undefined,
): BridgeRecentTradesFilter | null {
  if (value === "trades" || value === "all") return value;
  return null;
}

export function readBridgeRecentTradesFilter(): BridgeRecentTradesFilter {
  if (typeof window === "undefined") return BRIDGE_RECENT_TRADES_FILTER_DEFAULT;
  try {
    return (
      parseBridgeRecentTradesFilter(
        window.localStorage.getItem(BRIDGE_RECENT_TRADES_FILTER_STORAGE_KEY),
      ) ?? BRIDGE_RECENT_TRADES_FILTER_DEFAULT
    );
  } catch {
    return BRIDGE_RECENT_TRADES_FILTER_DEFAULT;
  }
}

export function subscribeBridgeRecentTradesFilter(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(BRIDGE_RECENT_TRADES_FILTER_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(
      BRIDGE_RECENT_TRADES_FILTER_CHANGE_EVENT,
      handler,
    );
    window.removeEventListener("storage", handler);
  };
}

export function writeBridgeRecentTradesFilter(
  next: BridgeRecentTradesFilter,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BRIDGE_RECENT_TRADES_FILTER_STORAGE_KEY, next);
    window.dispatchEvent(new Event(BRIDGE_RECENT_TRADES_FILTER_CHANGE_EVENT));
  } catch {
    /* private mode / quota */
  }
}

export type BridgeRecentActivitySnapshot = {
  /** Mixed glance kept for the household snapshot. The page uses the two lists. */
  rows: BridgeRecentActivityRow[];
  /** Newest Ist bookings — income, spending, and ATM withdrawals. Not mixed with trades. */
  bookings: BridgeRecentActivityRow[];
  /** Newest logbook rows (trades + transfers + fees). Not mixed with bookings. */
  trades: BridgeRecentActivityRow[];
  /** Newest capital executions (buy, sell, dividend) without transfer dust. */
  tradeExecutions?: BridgeRecentActivityRow[];
  hasActuals: boolean;
  hasLogbook: boolean;
  actualsHref: string;
  logbookHref: string;
  /** Person pills only on Alle when the household has more than one member. */
  showPersonPills: boolean;
};

export type BridgeRecentActivityActualInput = {
  id: string;
  date: string;
  createdAt: string;
  payee: string;
  category: string;
  amount: number;
  flow: "income" | "expense";
  accountId?: string | null;
  accountName?: string | null;
  /** Booking owner — used for household person initials. */
  userId?: string | null;
  /** Set when the row was imported. Null = captain-typed payee. */
  importHash?: string | null;
  /** Original bank text when a rename froze it. */
  bankPayee?: string | null;
};

export type BridgeRecentActivityLogbookInput = {
  id: string;
  transactionDate: string;
  transactionType: string;
  symbol: string;
  name: string | null;
  amountEur: number;
  notes?: string | null;
  externalRef?: string | null;
  accountId?: string | null;
  accountName?: string | null;
  userId?: string | null;
  /** Stored lot size. Omitted on older callers. */
  quantity?: number | null;
  /** Stored unit price. Omitted when the row has none. */
  price?: number | null;
  /** Trade currency for `price`. */
  currency?: string | null;
};

export type BridgeRecentActivityPersonRef = {
  initials: string;
  label: string;
};

/** Two-letter initials from a display or account name. */
export function bridgeRecentActivityInitials(label: string): string {
  const parts = label.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) {
    const only = parts[0] ?? "";
    return only.slice(0, 2).toUpperCase();
  }
  const first = parts[0]?.[0] ?? "";
  const last = parts[parts.length - 1]?.[0] ?? "";
  return `${first}${last}`.toUpperCase();
}

function resolveBridgeRecentActivityPerson(
  userId: string | null | undefined,
  personByUserId?: ReadonlyMap<string, BridgeRecentActivityPersonRef>,
): BridgeRecentActivityPersonRef | null {
  const id = userId?.trim();
  if (!id || !personByUserId) return null;
  return personByUserId.get(id) ?? null;
}

/** Avatar glyph: person initials, else first letters of the account name. */
export function bridgeRecentActivityAvatarInitials(row: {
  personInitials: string | null;
  accountName: string | null;
}): string | null {
  const person = row.personInitials?.trim() ?? "";
  if (person) return person;
  const account = row.accountName?.trim() ?? "";
  if (!account) return null;
  const initials = bridgeRecentActivityInitials(account);
  return initials || null;
}

/** Tooltip / aria for a trade avatar: person · account (empty parts drop). */
export function bridgeRecentActivityAvatarTitle(row: {
  personLabel: string | null;
  accountName: string | null;
}): string {
  return formatBridgeRecentActivityWhisper(row.personLabel, row.accountName);
}

/** Alle view, and the household has more than one member. */
export function bridgeRecentActivityShowPersonPills(input: {
  personFilter?: HouseholdPersonFilter;
  memberCount: number;
}): boolean {
  const kind = input.personFilter?.kind ?? "all";
  return kind === "all" && input.memberCount > 1;
}

/** Bookings figure: same-size €, narrow no-break space. */
export function bridgeRecentBookingAmountText(formatted: string): string {
  return formatted
    .replace(/\u00A0(?=€)/g, "\u202F")
    .replace(/(?<=€)\u00A0/g, "\u202F");
}

const LOGBOOK_TYPE_SET = new Set<string>(BRIDGE_RECENT_ACTIVITY_LOGBOOK_TYPES);

function isGlanceableLogbookType(
  type: string,
): type is BridgeRecentActivityLogbookType {
  return LOGBOOK_TYPE_SET.has(type);
}

/**
 * Logbook types have no budget category. Map each glance type onto a
 * canonical category so Übersicht reuses the same Westara tile as Ist.
 * `transfer_in` / `transfer_out` use Kontotransfer (exchange arrows).
 */
export const BRIDGE_RECENT_ACTIVITY_LOGBOOK_TILE_CATEGORY = {
  buy: "Savings",
  sell: "Asset Sale Proceeds",
  dividend: "Dividends & Interest",
  transfer_in: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  transfer_out: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  fee: "Fees",
} as const satisfies Record<BridgeRecentActivityLogbookType, string>;

/**
 * Quiet plates for equity monograms. Gold and crimson stay on the amount,
 * so a ticker never looks like a gain, a loss, or a household category.
 */
const BRIDGE_TRADE_MARK_TINTS = [
  "var(--captain-tile-daily)",
  "var(--captain-tile-leisure)",
  "var(--captain-tile-move)",
  "var(--captain-navy)",
  "var(--captain-tile-services)",
  "var(--captain-tile-food)",
] as const;

export type BridgeTradeMark = {
  /** Bitcoin BTC uses orange ₿; Bitcoin XBT uses BLAKE2b navy XBT; equities use two ticker letters. */
  tone: "btc" | "xbt" | "equity";
  letters: string;
  tint: string;
};

function tradeMarkTint(core: string): string {
  let sum = 0;
  for (let i = 0; i < core.length; i++) {
    sum += core.charCodeAt(i) * (i + 1);
  }
  return (
    BRIDGE_TRADE_MARK_TINTS[sum % BRIDGE_TRADE_MARK_TINTS.length] ??
    BRIDGE_TRADE_MARK_TINTS[0]
  );
}

/** Instrument plate for a logbook row. Not a household category glyph. */
export function bridgeTradeMark(symbol: string): BridgeTradeMark {
  const core = displayCfdBookSymbol(symbol)
    .replace(/[^A-Za-z0-9]/g, "")
    .toUpperCase();
  if (isXbtForkSymbol(symbol) || core === "XBT") {
    return { tone: "xbt", letters: "XBT", tint: "var(--captain-alloc-xbt)" };
  }
  if (isBtcSymbol(symbol)) {
    return { tone: "btc", letters: "BTC", tint: "var(--captain-btc)" };
  }
  return {
    tone: "equity",
    letters: core.slice(0, 2) || "•",
    tint: tradeMarkTint(core || symbol),
  };
}

/** Category string for `BudgetCategoryTile` — Ist stored category or logbook type map. */
export function bridgeRecentActivityTileCategory(
  row: Pick<BridgeRecentActivityRow, "kind" | "detail">,
): string {
  if (row.kind === "actuals") return row.detail;
  if (isGlanceableLogbookType(row.detail)) {
    return BRIDGE_RECENT_ACTIVITY_LOGBOOK_TILE_CATEGORY[row.detail];
  }
  return row.detail;
}

const NO_TRADE_DISPLAY = {
  symbol: null,
  instrumentName: null,
  displayTicker: null,
  displayName: null,
  quantity: null,
  unitPrice: null,
  tradeCurrency: null,
} as const;

function finiteOrNull(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return value;
}

function trimRecentActivityAccountName(
  raw: string | null | undefined,
): string | null {
  const t = raw?.replace(/\s+/g, " ").trim() ?? "";
  return t || null;
}

/** Konto nickname from the row, else the id map — never a raw UUID. */
export function resolveBridgeRecentActivityAccountName(
  row: { accountName?: string | null; accountId?: string | null },
  accountNameById?: ReadonlyMap<string, string>,
): string | null {
  const named = trimRecentActivityAccountName(row.accountName);
  if (named) return named;
  const id = row.accountId?.trim();
  if (!id || !accountNameById) return null;
  return trimRecentActivityAccountName(accountNameById.get(id) ?? null);
}

/** Whisper second line: category/type · account. Empty parts drop out. */
export function formatBridgeRecentActivityWhisper(
  ...parts: Array<string | null | undefined>
): string {
  return parts
    .map((part) => part?.replace(/\s+/g, " ").trim() ?? "")
    .filter(Boolean)
    .join(" · ");
}

function signedActualsAmount(
  amount: number,
  flow: "income" | "expense",
): number {
  const magnitude = Math.abs(amount);
  if (magnitude === 0) return 0;
  return flow === "expense" ? -magnitude : magnitude;
}

export function mapBridgeRecentActivityActual(
  row: BridgeRecentActivityActualInput,
  accountNameById?: ReadonlyMap<string, string>,
  person?: string | null,
  personByUserId?: ReadonlyMap<string, BridgeRecentActivityPersonRef>,
): BridgeRecentActivityRow | null {
  // Own-account moves are not spend. An ATM slip filed as Kontotransfer still
  // left the Giro, so Letzte Buchungen keeps it.
  if (
    isBudgetAccountTransferCategory(row.category) &&
    !isCashWithdrawalSplitSource(row.payee, row.bankPayee)
  ) {
    return null;
  }
  const amount = signedActualsAmount(row.amount, row.flow);
  if (amount === 0) return null;
  const category = row.category.trim();
  const title =
    budgetInboxPayeeDisplay(row.payee, {
      imported:
        row.importHash === undefined
          ? undefined
          : Boolean(row.importHash?.trim()),
      bankPayee: row.bankPayee,
    }).title ||
    row.payee.trim() ||
    category;
  if (!title) return null;
  const personRef = resolveBridgeRecentActivityPerson(
    row.userId,
    personByUserId,
  );
  return {
    id: `actuals:${row.id}`,
    kind: "actuals",
    date: row.date,
    sortAt: row.createdAt || row.date,
    title,
    ...NO_TRADE_DISPLAY,
    detail: category,
    accountName: resolveBridgeRecentActivityAccountName(row, accountNameById),
    personInitials: personRef?.initials ?? null,
    personLabel: personRef?.label ?? null,
    amount,
    sourceId: row.id,
    href: withHouseholdPersonQuery(
      budgetSpendBookingHref(row.date, { tx: row.id }),
      person,
    ),
  };
}

export function mapBridgeRecentActivityLogbook(
  row: BridgeRecentActivityLogbookInput,
  accountNameById?: ReadonlyMap<string, string>,
  person?: string | null,
  personByUserId?: ReadonlyMap<string, BridgeRecentActivityPersonRef>,
): BridgeRecentActivityRow | null {
  if (!isGlanceableLogbookType(row.transactionType)) return null;
  if (logbookRowIsDepotSnapshot(row.notes)) return null;
  if (logbookRowIsBtcWatchReconcile(row)) return null;
  if (!Number.isFinite(row.amountEur) || row.amountEur === 0) return null;
  const symbol = row.symbol.trim();
  const name = row.name?.trim() ?? "";
  const title = symbol || name;
  if (!title) return null;
  const instrument = formatBridgeTradeInstrument(symbol, name);
  const personRef = resolveBridgeRecentActivityPerson(
    row.userId,
    personByUserId,
  );
  return {
    id: `logbook:${row.id}`,
    kind: "logbook",
    date: row.transactionDate,
    sortAt: `${row.transactionDate}\t${row.id}`,
    title,
    symbol: symbol || null,
    instrumentName: name || null,
    displayTicker: instrument.ticker || null,
    displayName: instrument.name,
    quantity: finiteOrNull(row.quantity),
    unitPrice: finiteOrNull(row.price),
    tradeCurrency: row.currency?.trim().toUpperCase() || null,
    detail: row.transactionType,
    accountName: resolveBridgeRecentActivityAccountName(row, accountNameById),
    personInitials: personRef?.initials ?? null,
    personLabel: personRef?.label ?? null,
    amount: row.amountEur,
    sourceId: row.id,
    href: withHouseholdPersonQuery(
      buildLogbookTransactionHref({
        transactionId: row.id,
        accountId: row.accountId ?? undefined,
        symbol,
        transactionDate: row.transactionDate,
      }),
      person,
    ),
  };
}

function compareRecentActivity(
  a: BridgeRecentActivityRow,
  b: BridgeRecentActivityRow,
): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  if (a.sortAt !== b.sortAt) return a.sortAt < b.sortAt ? 1 : -1;
  return a.id < b.id ? 1 : -1;
}

export function mixBridgeRecentActivityRows(
  actuals: readonly BridgeRecentActivityActualInput[],
  logbook: readonly BridgeRecentActivityLogbookInput[],
  limit = BRIDGE_RECENT_ACTIVITY_LIMIT,
  accountNameById?: ReadonlyMap<string, string>,
  person?: string | null,
  personByUserId?: ReadonlyMap<string, BridgeRecentActivityPersonRef>,
): BridgeRecentActivityRow[] {
  const rows: BridgeRecentActivityRow[] = [];
  for (const row of actuals) {
    const mapped = mapBridgeRecentActivityActual(
      row,
      accountNameById,
      person,
      personByUserId,
    );
    if (mapped) rows.push(mapped);
  }
  for (const row of logbook) {
    const mapped = mapBridgeRecentActivityLogbook(
      row,
      accountNameById,
      person,
      personByUserId,
    );
    if (mapped) rows.push(mapped);
  }
  rows.sort(compareRecentActivity);
  return rows.slice(0, Math.max(0, limit));
}

export function buildBridgeRecentActivitySnapshot(input: {
  actuals: readonly BridgeRecentActivityActualInput[];
  logbook: readonly BridgeRecentActivityLogbookInput[];
  personFilter?: HouseholdPersonFilter;
  limit?: number;
  accountNameById?: ReadonlyMap<string, string>;
  personByUserId?: ReadonlyMap<string, BridgeRecentActivityPersonRef>;
  /** Household size. Falls back to the member map when omitted. */
  householdMemberCount?: number;
}): BridgeRecentActivitySnapshot {
  const person = input.personFilter
    ? serializeHouseholdPersonFilter(input.personFilter)
    : "all";
  const rows = mixBridgeRecentActivityRows(
    input.actuals,
    input.logbook,
    input.limit,
    input.accountNameById,
    person,
    input.personByUserId,
  );
  const bookings = mixBridgeRecentActivityRows(
    input.actuals,
    [],
    input.limit,
    input.accountNameById,
    person,
    input.personByUserId,
  );
  const trades = mixBridgeRecentActivityRows(
    [],
    input.logbook,
    input.limit ?? BRIDGE_RECENT_TRADES_LIMIT,
    input.accountNameById,
    person,
    input.personByUserId,
  );
  const tradeExecutions = mixBridgeRecentActivityRows(
    [],
    input.logbook.filter((row) =>
      isBridgeTradeExecutionType(row.transactionType),
    ),
    input.limit ?? BRIDGE_RECENT_TRADES_LIMIT,
    input.accountNameById,
    person,
    input.personByUserId,
  );
  const hasActuals = rows.some((row) => row.kind === "actuals");
  const hasLogbook = rows.some((row) => row.kind === "logbook");
  return {
    rows,
    bookings,
    trades,
    tradeExecutions,
    hasActuals,
    hasLogbook,
    actualsHref: `${withHouseholdPersonQuery(
      withBudgetSpendView("/budget/spend", "bookings"),
      person,
    )}#${BUDGET_TRANSACTIONS_INBOX_ID}`,
    logbookHref: withHouseholdPersonQuery("/log", person),
    showPersonPills: bridgeRecentActivityShowPersonPills({
      personFilter: input.personFilter,
      memberCount:
        input.householdMemberCount ?? input.personByUserId?.size ?? 0,
    }),
  };
}

export function isBridgeRecentActivityLogbookType(
  value: string,
): value is BridgeRecentActivityLogbookType {
  return isGlanceableLogbookType(value);
}
