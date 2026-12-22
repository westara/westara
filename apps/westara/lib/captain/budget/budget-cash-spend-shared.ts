/**
 * Portemonnaie Ausgabe: one amount, one category.
 * Oldest deposited ATM slip first, then a wallet expense for the rest.
 * The captain never picks the arrival path.
 */

import { parseBudgetMoneyInput } from "@/lib/captain/budget/budget-money-input-shared";

export type PortemonnaieSpendSlip = {
  id: string;
  date: string;
  /** Euros of this slip that are still in the tin. */
  amount: number;
  autoRest?: boolean;
};

export type PortemonnaieSpendAllocation = {
  slipId: string;
  amount: number;
};

export type PortemonnaieSpendPlan =
  | {
      ok: true;
      allocations: PortemonnaieSpendAllocation[];
      /** Euros booked as a normal Ausgabe on the Portemonnaie. */
      walletExpense: number;
    }
  | { ok: false; reason: "empty" | "over_balance" };

function cents(value: number): number {
  return Math.round(value * 100);
}

function fromCents(value: number): number {
  return value / 100;
}

/**
 * Slips whose ATM deposit is already in the tin. An undeposited Giro row is
 * not cash yet — spending it would create a deposit and raise the stand.
 * autoRest is already out of the tin.
 */
export function isDepositedSpendSlip(input: {
  autoRest?: boolean;
  identityId: string;
  depositedIdentityIds: readonly string[];
}): boolean {
  if (input.autoRest) return false;
  return input.depositedIdentityIds.includes(input.identityId);
}

/** A chip fills the amount only while the field is empty or zero. */
export function cashSpendChipFillsAmount(raw: string): boolean {
  const parsed = parseBudgetMoneyInput(raw);
  return parsed == null || parsed === 0;
}

/** True when the typed euros are inside the stand (cents). */
export function cashSpendAmountAllowed(amount: number, stand: number): boolean {
  if (!Number.isFinite(amount) || !Number.isFinite(stand)) return false;
  return cents(amount) > 0 && cents(amount) <= cents(stand);
}

/**
 * Plan one Ausgabe. `stand` is the ceiling. Slips are optional and already
 * filtered to deposited, non-autoRest rows. Oldest date, then id.
 */
export function planPortemonnaieSpend(input: {
  stand: number;
  amount: number;
  slips: readonly PortemonnaieSpendSlip[];
}): PortemonnaieSpendPlan {
  const amountCents = cents(input.amount);
  const standCents = cents(input.stand);
  if (!Number.isFinite(input.amount) || amountCents <= 0) {
    return { ok: false, reason: "empty" };
  }
  if (!Number.isFinite(input.stand) || amountCents > standCents) {
    return { ok: false, reason: "over_balance" };
  }
  const slips = input.slips
    .filter(
      (slip) =>
        slip.autoRest !== true &&
        Number.isFinite(slip.amount) &&
        cents(slip.amount) > 0,
    )
    .slice()
    .sort(
      (a, b) =>
        a.date.slice(0, 10).localeCompare(b.date.slice(0, 10)) ||
        a.id.localeCompare(b.id),
    );
  let left = amountCents;
  const allocations: PortemonnaieSpendAllocation[] = [];
  for (const slip of slips) {
    if (left <= 0) break;
    const take = Math.min(left, cents(slip.amount), standCents);
    if (take <= 0) continue;
    allocations.push({ slipId: slip.id, amount: fromCents(take) });
    left -= take;
  }
  return {
    ok: true,
    allocations,
    walletExpense: fromCents(left),
  };
}
