/**
 * A new price from the same payee is a change to the contract, not a second
 * contract: the old price stops, then the new one starts. While both are
 * charged they are two contracts. Pure, no UI and no database.
 */

import {
  bookingPayeeCoreKeys,
  CONTRACT_PRICE_MAX_RATIO,
  contractPayeeStem,
  isContractAmountPriceStep,
} from "@/lib/captain/contracts/contracts-evidence-shared";
import { contractExcludesPriceHighlight } from "@/lib/captain/contracts/contracts-row-flags-shared";
import {
  amountsWithinBand,
  isUtilityContractCategory,
} from "@/lib/captain/contracts/contracts-scan-shared";
import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";

export type ContractPriceRow = Pick<
  HouseholdContractRow,
  | "id"
  | "userId"
  | "status"
  | "displayName"
  | "category"
  | "kind"
  | "currency"
  | "cadence"
  | "lastAmount"
> & {
  evidenceBookings: readonly {
    id: string;
    date: string;
    amount: number;
    payee: string;
  }[];
};

export type ContractPriceChange = {
  contractId: string;
  from: number;
  to: number;
  direction: "higher" | "lower";
  /** First charge at the new price. */
  sinceIso: string;
  /** Suggestions that hold the new price's bookings. Empty: already linked. */
  suggestionIds: string[];
};

export type ContractFormerPrice = { amount: number; untilIso: string };

export type ContractPriceChanges = {
  byContractId: ReadonlyMap<string, ContractPriceChange>;
  formerByContractId: ReadonlyMap<string, ContractFormerPrice>;
  /** Suggestions that are a price of a contract, so nobody is asked twice. */
  priceSuggestionIds: ReadonlySet<string>;
};

function payeeStems(row: ContractPriceRow): Set<string> {
  const stems = new Set<string>();
  for (const name of [
    row.displayName,
    ...row.evidenceBookings.map((booking) => booking.payee),
  ]) {
    for (const key of bookingPayeeCoreKeys(name))
      stems.add(contractPayeeStem(key));
  }
  return stems;
}

type Priced = {
  row: ContractPriceRow;
  amount: number;
  first: string;
  last: string;
  months: Set<string>;
  stems: Set<string>;
};

const cents = (amount: number) => Math.round(Math.abs(amount) * 100);
const isUtility = (row: ContractPriceRow) =>
  isUtilityContractCategory(row.category, row.kind);

/** The row's price and the days it was charged. Null: nothing to compare. */
function pricedRow(row: ContractPriceRow): Priced | null {
  const bookings = [...row.evidenceBookings].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  // A suggestion's price moves with its newest charge; a contract's is typed.
  const amount = Math.abs(
    (row.status === "suggested" ? bookings.at(-1)?.amount : row.lastAmount) ??
      0,
  );
  if (!Number.isFinite(amount) || amount === 0) return null;
  const days = bookings
    .filter((booking) =>
      amountsWithinBand(booking.amount, amount, isUtility(row)),
    )
    .map((booking) => booking.date.slice(0, 10));
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return null;
  return {
    row,
    amount,
    first,
    last,
    months: new Set(days.map((day) => day.slice(0, 7))),
    stems: payeeStems(row),
  };
}

function samePayeeAndRhythm(contract: Priced, suggestion: Priced): boolean {
  const a = contract.row;
  const b = suggestion.row;
  if (a.userId !== b.userId || a.cadence !== b.cadence) return false;
  if (a.currency.toUpperCase() !== b.currency.toUpperCase()) return false;
  if (cents(contract.amount) === cents(suggestion.amount)) return false;
  const high = Math.max(contract.amount, suggestion.amount);
  const low = Math.min(contract.amount, suggestion.amount);
  if (high > low * CONTRACT_PRICE_MAX_RATIO) return false;
  return [...suggestion.stems].some((stem) => contract.stems.has(stem));
}

/** One price after the other. Two at the same time are two contracts. */
function inSequence(prices: readonly Priced[]): boolean {
  return prices.every((price, index) => {
    const before = prices[index - 1];
    return !before || before.last < price.first;
  });
}

function twoMonths(prices: readonly Priced[]): boolean {
  return new Set(prices.flatMap((price) => [...price.months])).size >= 2;
}

/** A step within bookings the contract already holds. */
function linkedPriceChange(contract: Priced): ContractPriceChange | null {
  const { row, amount: from } = contract;
  if (contractExcludesPriceHighlight(row)) return null;
  const days = new Map<number, string[]>();
  for (const booking of row.evidenceBookings) {
    const key = cents(booking.amount);
    days.set(key, [...(days.get(key) ?? []), booking.date.slice(0, 10)]);
  }
  let best: { cents: number; first: string; last: string } | null = null;
  for (const [groupCents, unsorted] of days) {
    const months = new Set(unsorted.map((day) => day.slice(0, 7)));
    // Several charges a month are top-ups, not a monthly price.
    const oncePerMonth =
      row.cadence === "weekly" ||
      row.cadence === "irregular" ||
      unsorted.length === months.size;
    if (months.size < 2 || !oncePerMonth) continue;
    if (
      !isContractAmountPriceStep({
        bookings: row.evidenceBookings,
        contractAmount: from,
        groupCents,
      })
    ) {
      continue;
    }
    const sorted = unsorted.sort();
    const first = sorted[0];
    const last = sorted.at(-1);
    if (!first || !last) continue;
    if (!best || last > best.last) best = { cents: groupCents, first, last };
  }
  if (!best) return null;
  const to = best.cents / 100;
  return {
    contractId: row.id,
    from,
    to,
    direction: to > from ? "higher" : "lower",
    sinceIso: best.first,
    suggestionIds: [],
  };
}

/** Price changes and former prices among one list of contracts. */
export function contractPriceChanges(
  rows: readonly ContractPriceRow[],
): ContractPriceChanges {
  const priced = (status: ContractPriceRow["status"]) =>
    rows
      .filter((row) => row.status === status)
      .map(pricedRow)
      .filter((row): row is Priced => row != null);
  const contracts = priced("active");
  const later = new Map<string, Priced[]>();
  const earlier = new Map<string, Priced[]>();
  for (const suggestion of priced("suggested")) {
    const matches = contracts.filter(
      (contract) =>
        samePayeeAndRhythm(contract, suggestion) &&
        (contract.last < suggestion.first || suggestion.last < contract.first),
    );
    const contract = matches[0];
    if (!contract || matches.length > 1) continue;
    const side = contract.last < suggestion.first ? later : earlier;
    const list = side.get(contract.row.id) ?? [];
    list.push(suggestion);
    side.set(contract.row.id, list);
  }

  const byContractId = new Map<string, ContractPriceChange>();
  const formerByContractId = new Map<string, ContractFormerPrice>();
  const priceSuggestionIds = new Set<string>();
  const settled = (prices: Priced[] | undefined): Priced[] => {
    if (!prices) return [];
    prices.sort((a, b) => a.first.localeCompare(b.first));
    return inSequence(prices) && twoMonths(prices) ? prices : [];
  };

  for (const contract of contracts) {
    const id = contract.row.id;
    const next = settled(later.get(id));
    const newest = next.at(-1);
    if (newest) {
      // The same new price can sit in two suggestions, one per spelling.
      let since = newest.first;
      for (const price of [...next].reverse()) {
        if (cents(price.amount) !== cents(newest.amount)) break;
        since = price.first;
      }
      byContractId.set(id, {
        contractId: id,
        from: contract.amount,
        to: newest.amount,
        direction: newest.amount > contract.amount ? "higher" : "lower",
        sinceIso: since,
        suggestionIds: next.map((price) => price.row.id),
      });
      for (const price of next) priceSuggestionIds.add(price.row.id);
    } else {
      const linked = linkedPriceChange(contract);
      if (linked) byContractId.set(id, linked);
    }
    const former = settled(earlier.get(id));
    const last = former.at(-1);
    if (last) {
      formerByContractId.set(id, { amount: last.amount, untilIso: last.last });
      for (const price of former) priceSuggestionIds.add(price.row.id);
    }
  }
  return { byContractId, formerByContractId, priceSuggestionIds };
}

/** Suggestions still worth asking about as a contract of their own. */
export function openContractSuggestions<
  T extends Pick<HouseholdContractRow, "id" | "status">,
>(rows: readonly T[], changes: ContractPriceChanges): T[] {
  return rows.filter(
    (row) =>
      row.status === "suggested" && !changes.priceSuggestionIds.has(row.id),
  );
}
