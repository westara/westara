/**
 * The second look at a debit that payee and price alone could not place: two
 * contracts share both, the bank spells the payee another way, or the payee
 * bills by usage. The rhythm decides, and only when one contract fits. Pure.
 */

import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import {
  bookingPayeeCoreKeys,
  CONTRACT_PRICE_MAX_RATIO,
  contractPayeeStem,
  contractStatusReconcilesEvidence,
  type UnlinkedBookingForContract,
} from "@/lib/captain/contracts/contracts-evidence-shared";
import {
  amountsWithinBand,
  isUtilityContractCategory,
} from "@/lib/captain/contracts/contracts-scan-shared";
import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";
import { addCalendarMonths } from "@/lib/captain/contracts/contracts-table-shared";

export type ContractLinkTarget = Pick<
  HouseholdContractRow,
  | "id"
  | "status"
  | "displayName"
  | "category"
  | "kind"
  | "cadence"
  | "lastAmount"
> & { linked: readonly { date: string; amount: number; payee: string }[] };

type OpenDebit = UnlinkedBookingForContract & { date: string };

type Candidate = {
  target: ContractLinkTarget;
  /** Months between two debits. */
  step: number;
  days: string[];
  stems: Set<string>;
  references: Set<string>;
  /** Lowest and highest amount to accept when the payee bills by usage. */
  usage: readonly [number, number] | null;
};

/** Weekends and holidays move a debit by days. */
const DUE_TOLERANCE_DAYS = 5;
const STEP_MONTHS: Partial<Record<ContractLinkTarget["cadence"], number>> = {
  monthly: 1,
  quarterly: 3,
  yearly: 12,
};

const DAY_MS = 86_400_000;
const daysApart = (a: string, b: string) =>
  Math.abs(Date.parse(a) - Date.parse(b)) / DAY_MS;
const samePeriod = (a: string, b: string, step: number) =>
  daysApart(a, b) < step * 15;

const stemsOf = (payee: string, bankPayee?: string | null) =>
  bookingPayeeCoreKeys(payee, bankPayee).map(contractPayeeStem);
/** Customer, member or mandate numbers a bank puts in the text. */
const referencesOf = (text: string) => text.match(/\b\d{6,}\b/g) ?? [];

/** The nearest linked debit, moved by whole steps, lands on this day. */
function isDue(candidate: Candidate, day: string): boolean {
  const nearest = [...candidate.days].sort(
    (a, b) => daysApart(a, day) - daysApart(b, day),
  )[0];
  if (!nearest) return false;
  const sign = day < nearest ? -1 : 1;
  const steps = Math.round(
    daysApart(nearest, day) / (candidate.step * (365.25 / 12)),
  );
  const due = addCalendarMonths(nearest, sign * steps * candidate.step);
  return steps > 0 && due != null && daysApart(due, day) <= DUE_TOLERANCE_DAYS;
}

/**
 * At least three debits, one per period, too far apart to be one price and
 * its change.
 */
function usageRange(
  target: ContractLinkTarget,
  days: readonly string[],
  step: number,
): Candidate["usage"] {
  if (days.length < 3 || days.length !== target.linked.length) return null;
  const amounts = target.linked.map((booking) => Math.abs(booking.amount));
  const low = Math.min(...amounts);
  const high = Math.max(...amounts);
  if (high <= low * CONTRACT_PRICE_MAX_RATIO) return null;
  const sorted = [...days].sort();
  const regular = sorted.slice(1).every((day, index) => {
    const due = addCalendarMonths(sorted[index] ?? day, step);
    return due != null && daysApart(due, day) <= DUE_TOLERANCE_DAYS;
  });
  return regular
    ? [low / CONTRACT_PRICE_MAX_RATIO, high * CONTRACT_PRICE_MAX_RATIO]
    : null;
}

function candidateOf(target: ContractLinkTarget): Candidate {
  const days = [
    ...new Set(target.linked.map((booking) => booking.date.slice(0, 10))),
  ];
  const step = STEP_MONTHS[target.cadence] ?? 0;
  const texts = [
    target.displayName,
    ...target.linked.map((booking) => booking.payee),
  ];
  return {
    target,
    step,
    days,
    stems: new Set(texts.flatMap((text) => stemsOf(text))),
    references: new Set(texts.flatMap(referencesOf)),
    usage: step > 0 ? usageRange(target, days, step) : null,
  };
}

/** Same payee; a reference only one of them knows settles which. */
function samePayee(
  candidates: readonly Candidate[],
  debit: OpenDebit,
): Candidate[] {
  const stems = stemsOf(debit.payee, debit.bankPayee);
  const matches = candidates.filter((item) =>
    stems.some((stem) => item.stems.has(stem)),
  );
  for (const reference of referencesOf(debit.payee)) {
    const owners = matches.filter((item) => item.references.has(reference));
    if (owners.length === 1) return owners;
  }
  return matches;
}

function pickByRhythm(
  candidates: readonly Candidate[],
  debit: OpenDebit,
): Candidate | null {
  const amount = Math.abs(debit.amount);
  const payees = samePayee(candidates, debit);
  const priced = payees.filter(
    ({ target }) =>
      target.lastAmount != null &&
      amountsWithinBand(
        amount,
        target.lastAmount,
        isUtilityContractCategory(target.category, target.kind),
      ),
  );
  const sole = payees.length === 1 ? payees[0] : undefined;
  const byUsage =
    sole?.usage && amount >= sole.usage[0] && amount <= sole.usage[1];
  const fits = (
    priced.length === 0 && byUsage && sole ? [sole] : priced
  ).filter(
    (item) =>
      item.step > 0 &&
      isDue(item, debit.date) &&
      !item.days.some((day) => samePeriod(day, debit.date, item.step)),
  );
  const only = fits.length === 1 ? fits[0] : undefined;
  return only?.target.status === "active" ? only : null;
}

/** Contract id to the ids of the open debits that belong to it. */
export function linkDebitsByRhythm(input: {
  contracts: readonly ContractLinkTarget[];
  bookings: readonly OpenDebit[];
}): Map<string, string[]> {
  const candidates = input.contracts
    .filter((target) => contractStatusReconcilesEvidence(target.status))
    .map(candidateOf);
  const picks = input.bookings.flatMap((booking) => {
    if (booking.flow !== "expense" || booking.transferPairId) return [];
    if (isBudgetAccountTransferCategory(booking.category ?? "")) return [];
    if (!Number.isFinite(booking.amount) || booking.amount === 0) return [];
    const debit = { ...booking, date: booking.date.slice(0, 10) };
    const candidate = pickByRhythm(candidates, debit);
    return candidate ? [{ debit, candidate }] : [];
  });
  const links = new Map<string, string[]>();
  for (const { debit, candidate } of picks) {
    // Two debits for one period: which one is the contract's is unclear.
    const rival = picks.some(
      (other) =>
        other.debit.id !== debit.id &&
        other.candidate === candidate &&
        samePeriod(other.debit.date, debit.date, candidate.step),
    );
    if (rival) continue;
    const { id } = candidate.target;
    links.set(id, [...(links.get(id) ?? []), debit.id]);
  }
  return links;
}
