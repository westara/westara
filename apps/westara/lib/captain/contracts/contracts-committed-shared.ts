/** Overview “committed / month” — last-seen amount, not dossier price. */

import {
  type ContractCadence,
  type ContractStatus,
  contractCountsTowardCommitted,
} from "@/lib/captain/contracts/contracts-shared";

export type ContractCadenceAmountInput = {
  cadence: ContractCadence;
  /** Stored contract amount (native on the book; portfolio base on the Overview tile). */
  lastSeenBase: number | null;
  /** Dossier monthly equivalent — used only for irregular. */
  monthlyEquivalentBase?: number | null;
};

export type ContractCommittedInput = ContractCadenceAmountInput & {
  status: ContractStatus;
};

/**
 * Annualize last-seen by cadence. Status-agnostic (the book shows paused /
 * ended too). Irregular without a typed monthly equivalent is omitted —
 * do not invent a year from a one-off last-seen.
 *
 * weekly × 52 · monthly × 12 · quarterly × 4 · yearly × 1.
 */
/** Phone row amount. Irregular with no last debit shows the monthly equivalent, not × 12. */
export function contractPhoneRowDebit(
  input: ContractCadenceAmountInput,
): number | null {
  if (input.lastSeenBase != null && Number.isFinite(input.lastSeenBase)) {
    return input.lastSeenBase;
  }
  if (input.cadence === "irregular") {
    const equiv = input.monthlyEquivalentBase;
    if (equiv == null || !Number.isFinite(equiv)) return null;
    return equiv;
  }
  return yearlyPaymentFromLastSeen(input);
}

export function yearlyPaymentFromLastSeen(
  input: ContractCadenceAmountInput,
): number | null {
  if (input.cadence === "irregular") {
    const equiv = input.monthlyEquivalentBase;
    if (equiv == null || !Number.isFinite(equiv)) return null;
    return equiv * 12;
  }
  const last = input.lastSeenBase;
  if (last == null || !Number.isFinite(last)) return null;
  switch (input.cadence) {
    case "weekly":
      return last * 52;
    case "monthly":
      return last * 12;
    case "quarterly":
      return last * 4;
    case "yearly":
      return last;
    default:
      return null;
  }
}

/** Null = omit from the tile (irregular without equivalent, non-active, or unset). */
export function monthlyCommittedFromLastSeen(
  input: ContractCommittedInput,
): number | null {
  if (!contractCountsTowardCommitted(input.status)) return null;
  const yearly = yearlyPaymentFromLastSeen(input);
  if (yearly == null) return null;
  return yearly / 12;
}

export function sumCommittedMonthly(
  rows: readonly ContractCommittedInput[],
): number {
  let sum = 0;
  let any = false;
  for (const row of rows) {
    const monthly = monthlyCommittedFromLastSeen(row);
    if (monthly == null) continue;
    sum += monthly;
    any = true;
  }
  return any ? sum : 0;
}

export function shouldShowCommittedTile(
  gateOn: boolean,
  rows: readonly ContractCommittedInput[],
): boolean {
  if (!gateOn) return false;
  return rows.some((row) => monthlyCommittedFromLastSeen(row) != null);
}

export type ContractsNextDue = {
  contractId: string;
  /** Last debit in portfolio base; null when unknown. */
  amount: number | null;
  dueIso: string;
};

/**
 * Earliest next debit among active contracts. Same day: the larger debit
 * first, so the line names the one that matters for the account.
 */
export function pickContractsNextDue(
  rows: readonly {
    contractId: string;
    countsTowardCommitted: boolean;
    amount: number | null;
    dueIso: string | null;
  }[],
): ContractsNextDue | null {
  let best: ContractsNextDue | null = null;
  for (const row of rows) {
    if (!row.countsTowardCommitted || !row.dueIso) continue;
    const amount =
      row.amount != null && Number.isFinite(row.amount)
        ? Math.abs(row.amount)
        : null;
    if (
      best == null ||
      row.dueIso < best.dueIso ||
      (row.dueIso === best.dueIso && (amount ?? 0) > (best.amount ?? 0))
    ) {
      best = { contractId: row.contractId, amount, dueIso: row.dueIso };
    }
  }
  return best;
}
