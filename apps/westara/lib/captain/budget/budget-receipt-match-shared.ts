/**
 * Compute-first Amazon receipt → Actuals split proposal.
 * Unique exact Σ Total Amount / Total Owed first; otherwise remainder on
 * existing Other. N-order cover is a unique subset, capped.
 */

import { bankBookingHeadline } from "@/lib/captain/budget/bank-booking-identity-shared";
import { UNCATEGORIZED_BUDGET_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import type { AmazonReceiptItem } from "@/lib/captain/budget/budget-receipt-amazon-shared";
import { looksLikeAmazonActualsPayee } from "@/lib/captain/budget/budget-receipt-amazon-shared";
import {
  type BudgetSplitAwareRow,
  budgetSplitNewSplitConflict,
  budgetTransactionIsSplitIdentity,
  budgetTransactionIsSplitLeg,
  centsToEuros,
  computeBudgetSplitRemainderEuros,
  eurosToCents,
} from "@/lib/captain/budget/budget-split-shared";

export const AMAZON_RECEIPT_WINDOW_DAYS = 7;
export const AMAZON_RECEIPT_FALLBACK_DAYS = 90;
/** Max nearby orders enumerated for a unique N-order cents cover. */
export const AMAZON_RECEIPT_COMBINE_CAP = 8;
/** Persist a code so remainder memos are not English literals in DE books. */
export const AMAZON_UNASSIGNED_MEMO = "amazon_unassigned";

export function isAmazonUnassignedMemo(
  notes: string | null | undefined,
): boolean {
  return notes === AMAZON_UNASSIGNED_MEMO || notes === "Amazon / unassigned";
}

export function normalizeAmazonUnassignedMemo(
  notes: string | null | undefined,
): string | null {
  if (notes == null || notes === "") return notes ?? null;
  return isAmazonUnassignedMemo(notes) ? AMAZON_UNASSIGNED_MEMO : notes;
}

export type AmazonMatchBooking = BudgetSplitAwareRow & {
  id: string;
  date: string;
  amount: number;
  payee: string;
  flow: "expense" | "income" | string;
};

export type AmazonReceiptProposedPart = {
  amount: number;
  category: string;
  notes: string | null;
};

export type AmazonReceiptLineSnapshot = {
  orderId: string;
  orderDate: string;
  asin: string;
  title: string;
  quantity: number;
  amount: number;
  status: string;
  sourceHash: string;
};

export type AmazonReceiptProposal = {
  identityId: string;
  payee: string;
  date: string;
  amount: number;
  /** Unique cents cover vs gift/partial leftover on Other. */
  coverage: "exact" | "remainder";
  kind: "split" | "recategorize";
  parts: AmazonReceiptProposedPart[];
  remainderCategory: string;
  remainderNotes: string | null;
  itemSourceHashes: string[];
  lines: AmazonReceiptLineSnapshot[];
};

export type AmazonReceiptMatchResult = {
  proposals: AmazonReceiptProposal[];
  unmatchedBookingIds: string[];
  unusedItemHashes: string[];
};

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function inInclusiveRange(iso: string, start: string, end: string): boolean {
  return iso >= start && iso <= end;
}

function daysBetween(a: string, b: string): number {
  const ms = Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`);
  return Math.abs(ms) / 86_400_000;
}

export function isAmazonReceiptCandidateBooking(
  row: AmazonMatchBooking,
): boolean {
  if (row.flow !== "expense") return false;
  if (budgetSplitNewSplitConflict(row) != null) return false;
  if (budgetTransactionIsSplitIdentity(row)) return false;
  if (budgetTransactionIsSplitLeg(row)) return false;
  return looksLikeAmazonActualsPayee(row.payee);
}

export function amazonReceiptGrokTitleWindow(asOfDate: string): {
  start: string;
  end: string;
} {
  return {
    start: addDaysIso(asOfDate, -AMAZON_RECEIPT_WINDOW_DAYS),
    end: addDaysIso(asOfDate, AMAZON_RECEIPT_WINDOW_DAYS),
  };
}

/** Leftover Grok ±7 around unmatched Amazon debits, not the newest/oldest inbox row. */
export function amazonReceiptLeftoverTitleWindow(
  bookings: readonly AmazonMatchBooking[],
): { start: string; end: string } | null {
  const amazon = bookings.filter(isAmazonReceiptCandidateBooking);
  if (amazon.length === 0) return null;
  let start = addDaysIso(amazon[0].date, -AMAZON_RECEIPT_WINDOW_DAYS);
  let end = addDaysIso(amazon[0].date, AMAZON_RECEIPT_WINDOW_DAYS);
  for (const row of amazon.slice(1)) {
    const nextStart = addDaysIso(row.date, -AMAZON_RECEIPT_WINDOW_DAYS);
    const nextEnd = addDaysIso(row.date, AMAZON_RECEIPT_WINDOW_DAYS);
    if (nextStart < start) start = nextStart;
    if (nextEnd > end) end = nextEnd;
  }
  return { start, end };
}

/** Ephemeral L1…Ln ids so order id / ASIN never go to Grok. */
export function amazonReceiptLeftoverPromptRows(
  items: readonly AmazonReceiptItem[],
): { promptId: string; sourceHash: string }[] {
  return items.map((item, index) => ({
    promptId: `L${index + 1}`,
    sourceHash: item.sourceHash,
  }));
}

export function amazonReceiptOrderWindow(input: {
  bookings: readonly AmazonMatchBooking[];
  asOfDate: string;
}): { start: string; end: string } {
  const amazon = input.bookings.filter(isAmazonReceiptCandidateBooking);
  if (amazon.length === 0) {
    return {
      start: addDaysIso(input.asOfDate, -AMAZON_RECEIPT_FALLBACK_DAYS),
      end: input.asOfDate,
    };
  }
  let start = addDaysIso(amazon[0].date, -AMAZON_RECEIPT_FALLBACK_DAYS);
  let end = addDaysIso(amazon[0].date, AMAZON_RECEIPT_WINDOW_DAYS);
  for (const row of amazon.slice(1)) {
    const nextStart = addDaysIso(row.date, -AMAZON_RECEIPT_FALLBACK_DAYS);
    const nextEnd = addDaysIso(row.date, AMAZON_RECEIPT_WINDOW_DAYS);
    if (nextStart < start) start = nextStart;
    if (nextEnd > end) end = nextEnd;
  }
  return { start, end };
}

export function amazonReceiptItemsInWindow(
  items: readonly AmazonReceiptItem[],
  window: { start: string; end: string },
): AmazonReceiptItem[] {
  return items.filter((item) =>
    inInclusiveRange(item.orderDate, window.start, window.end),
  );
}

function collapseParts(
  items: readonly AmazonReceiptItem[],
  categorizeTitle: (title: string, sourceHash: string) => string,
): AmazonReceiptProposedPart[] {
  const byCategory = new Map<string, number>();
  for (const item of items) {
    const category =
      categorizeTitle(item.title, item.sourceHash) ||
      UNCATEGORIZED_BUDGET_CATEGORY;
    byCategory.set(
      category,
      (byCategory.get(category) ?? 0) + eurosToCents(item.totalOwed),
    );
  }
  return [...byCategory.entries()].map(([category, cents]) => ({
    amount: centsToEuros(cents),
    category,
    notes: null,
  }));
}

function snapshotLines(
  items: readonly AmazonReceiptItem[],
): AmazonReceiptLineSnapshot[] {
  return items.map((item) => ({
    orderId: item.orderId,
    orderDate: item.orderDate,
    asin: item.asin,
    title: item.title,
    quantity: item.quantity,
    amount: item.totalOwed,
    status: item.status,
    sourceHash: item.sourceHash,
  }));
}

const PRODUCT_LABEL_MAX_CHARS = 56;
const PRODUCT_LABEL_MAX_TITLES = 2;

/** Compact product titles for the confirm list — not the full CSV. */
export function amazonReceiptProductLabels(
  lines: readonly Pick<AmazonReceiptLineSnapshot, "title">[],
): { titles: string[]; extra: number } {
  const seen = new Set<string>();
  const titles: string[] = [];
  for (const line of lines) {
    const raw = line.title.trim().replace(/\s+/g, " ");
    if (!raw) continue;
    const clipped =
      raw.length > PRODUCT_LABEL_MAX_CHARS
        ? `${raw.slice(0, PRODUCT_LABEL_MAX_CHARS - 1).trimEnd()}…`
        : raw;
    const key = clipped.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    titles.push(clipped);
  }
  if (titles.length <= PRODUCT_LABEL_MAX_TITLES) {
    return { titles, extra: 0 };
  }
  return {
    titles: titles.slice(0, PRODUCT_LABEL_MAX_TITLES),
    extra: titles.length - PRODUCT_LABEL_MAX_TITLES,
  };
}

export function amazonReceiptRemainderEuros(
  proposal: Pick<AmazonReceiptProposal, "amount" | "parts">,
): number | null {
  return computeBudgetSplitRemainderEuros(
    proposal.amount,
    proposal.parts.map((part) => part.amount),
  );
}

export type AmazonReceiptCategoryTarget =
  | { role: "remainder" }
  | { role: "part"; index: number };

/** Review-sheet category override. Amounts and coverage stay as matched. */
export function withAmazonReceiptCategory(
  proposal: AmazonReceiptProposal,
  target: AmazonReceiptCategoryTarget,
  category: string,
): AmazonReceiptProposal {
  if (target.role === "remainder") {
    return {
      ...proposal,
      remainderCategory: category,
      parts:
        proposal.kind === "recategorize"
          ? proposal.parts.map((part, index) =>
              index === 0 ? { ...part, category } : part,
            )
          : proposal.parts,
    };
  }
  if (
    target.index < 0 ||
    target.index >= proposal.parts.length ||
    proposal.kind !== "split"
  ) {
    return proposal;
  }
  return {
    ...proposal,
    parts: proposal.parts.map((part, index) =>
      index === target.index ? { ...part, category } : part,
    ),
  };
}

function bookingFacts(
  identity: AmazonMatchBooking,
): Pick<AmazonReceiptProposal, "identityId" | "payee" | "date" | "amount"> {
  return {
    identityId: identity.id,
    payee: bankBookingHeadline(identity.payee) || identity.payee,
    date: identity.date,
    amount: identity.amount,
  };
}

function proposalFromItems(
  identity: AmazonMatchBooking,
  items: AmazonReceiptItem[],
  categorizeTitle: (title: string, sourceHash: string) => string,
): AmazonReceiptProposal | null {
  const identityCents = eurosToCents(identity.amount);
  const itemCents = items.reduce(
    (sum, item) => sum + eurosToCents(item.totalOwed),
    0,
  );
  const parts = collapseParts(items, categorizeTitle);
  const facts = bookingFacts(identity);
  const hashes = items.map((item) => item.sourceHash);
  const lines = snapshotLines(items);
  if (itemCents === identityCents) {
    if (parts.length < 2) {
      return {
        ...facts,
        coverage: "exact",
        kind: "recategorize",
        parts,
        remainderCategory: parts[0]?.category ?? UNCATEGORIZED_BUDGET_CATEGORY,
        remainderNotes: null,
        itemSourceHashes: hashes,
        lines,
      };
    }
    const remainder = parts[parts.length - 1];
    return {
      ...facts,
      coverage: "exact",
      kind: "split",
      parts: parts.slice(0, -1),
      remainderCategory: remainder.category,
      remainderNotes: remainder.notes,
      itemSourceHashes: hashes,
      lines,
    };
  }
  if (itemCents > identityCents) return null;
  const remainderCents = identityCents - itemCents;
  if (remainderCents <= 0 || parts.length === 0) return null;
  return {
    ...facts,
    coverage: "remainder",
    kind: "split",
    parts,
    remainderCategory: UNCATEGORIZED_BUDGET_CATEGORY,
    remainderNotes: AMAZON_UNASSIGNED_MEMO,
    itemSourceHashes: hashes,
    lines,
  };
}

type OrderGroup = {
  orderId: string;
  date: string;
  cents: number;
  items: AmazonReceiptItem[];
};

function groupOrders(items: readonly AmazonReceiptItem[]): OrderGroup[] {
  const byId = new Map<string, AmazonReceiptItem[]>();
  for (const item of items) {
    const key = item.orderId || item.sourceHash;
    const list = byId.get(key) ?? [];
    list.push(item);
    byId.set(key, list);
  }
  return [...byId.entries()].map(([orderId, grouped]) => ({
    orderId,
    date: grouped[0].orderDate,
    cents: grouped.reduce((sum, item) => sum + eurosToCents(item.totalOwed), 0),
    items: grouped,
  }));
}

function nearbyUnusedOrders(
  unusedOrders: readonly OrderGroup[],
  bookingDate: string,
  maxDays: number,
  cap?: number,
): OrderGroup[] {
  const nearby = unusedOrders
    .filter((order) => daysBetween(bookingDate, order.date) <= maxDays)
    .sort((a, b) => {
      const byProximity =
        daysBetween(bookingDate, a.date) - daysBetween(bookingDate, b.date);
      if (byProximity !== 0) return byProximity;
      const byDate = a.date.localeCompare(b.date);
      if (byDate !== 0) return byDate;
      return a.orderId.localeCompare(b.orderId);
    });
  return cap != null ? nearby.slice(0, cap) : nearby;
}

/** Unique subset of size ≥ 2 whose cents sum to target. Null if none or many. */
function uniqueExactOrderSubset(
  pool: readonly OrderGroup[],
  targetCents: number,
): OrderGroup[] | null {
  const candidates = pool.filter((order) => order.cents <= targetCents);
  const n = candidates.length;
  if (n < 2) return null;
  let found: OrderGroup[] | null = null;
  const limit = 1 << n;
  for (let mask = 1; mask < limit; mask += 1) {
    let bits = 0;
    let sum = 0;
    const picked: OrderGroup[] = [];
    for (let i = 0; i < n; i += 1) {
      if ((mask & (1 << i)) === 0) continue;
      bits += 1;
      sum += candidates[i].cents;
      picked.push(candidates[i]);
      if (sum > targetCents) break;
    }
    if (bits < 2 || sum !== targetCents) continue;
    if (found) return null;
    found = picked;
  }
  return found;
}

export function matchAmazonReceipts(input: {
  items: readonly AmazonReceiptItem[];
  bookings: readonly AmazonMatchBooking[];
  asOfDate: string;
  categorizeTitle?: (title: string, sourceHash: string) => string;
}): AmazonReceiptMatchResult {
  const categorizeTitle =
    input.categorizeTitle ?? (() => UNCATEGORIZED_BUDGET_CATEGORY);
  const candidates = input.bookings.filter(isAmazonReceiptCandidateBooking);
  const window = amazonReceiptOrderWindow({
    bookings: input.bookings,
    asOfDate: input.asOfDate,
  });
  const windowItems = amazonReceiptItemsInWindow(input.items, window);
  const unusedOrders = groupOrders(windowItems);
  const unusedBookings = [...candidates];
  const proposals: AmazonReceiptProposal[] = [];

  function takeUniqueCentsMatches(maxDays: number): void {
    for (const order of [...unusedOrders]) {
      const matches = unusedBookings.filter(
        (booking) =>
          eurosToCents(booking.amount) === order.cents &&
          daysBetween(booking.date, order.date) <= maxDays,
      );
      if (matches.length !== 1) continue;
      const booking = matches[0];
      const proposal = proposalFromItems(booking, order.items, categorizeTitle);
      if (!proposal) continue;
      proposals.push(proposal);
      unusedBookings.splice(unusedBookings.indexOf(booking), 1);
      unusedOrders.splice(unusedOrders.indexOf(order), 1);
    }
  }

  takeUniqueCentsMatches(AMAZON_RECEIPT_WINDOW_DAYS);
  takeUniqueCentsMatches(AMAZON_RECEIPT_FALLBACK_DAYS);

  for (const booking of [...unusedBookings]) {
    const pool = nearbyUnusedOrders(
      unusedOrders,
      booking.date,
      AMAZON_RECEIPT_WINDOW_DAYS,
      AMAZON_RECEIPT_COMBINE_CAP,
    );
    const subset = uniqueExactOrderSubset(pool, eurosToCents(booking.amount));
    if (!subset) continue;
    const proposal = proposalFromItems(
      booking,
      subset.flatMap((order) => order.items),
      categorizeTitle,
    );
    if (!proposal) continue;
    proposals.push(proposal);
    unusedBookings.splice(unusedBookings.indexOf(booking), 1);
    for (const order of subset) {
      unusedOrders.splice(unusedOrders.indexOf(order), 1);
    }
  }

  for (const booking of [...unusedBookings]) {
    const pool = nearbyUnusedOrders(
      unusedOrders,
      booking.date,
      AMAZON_RECEIPT_WINDOW_DAYS,
    );
    const target = eurosToCents(booking.amount);
    const under = pool.filter((order) => order.cents < target);
    if (under.length !== 1) continue;
    const proposal = proposalFromItems(
      booking,
      under[0].items,
      categorizeTitle,
    );
    if (proposal?.kind !== "split") continue;
    proposals.push(proposal);
    unusedBookings.splice(unusedBookings.indexOf(booking), 1);
    unusedOrders.splice(unusedOrders.indexOf(under[0]), 1);
  }

  proposals.sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount);

  return {
    proposals,
    unmatchedBookingIds: unusedBookings.map((row) => row.id),
    unusedItemHashes: unusedOrders.flatMap((order) =>
      order.items.map((item) => item.sourceHash),
    ),
  };
}
