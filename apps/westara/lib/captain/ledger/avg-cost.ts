/**
 * Average-cost (running mean) path + shared settlement-aware base unit cost.
 * Used when `profiles.cost_basis_method = average`, and by FIFO lot base costs
 * for per-buy unit cost in portfolio base.
 */
import { POSITION_QTY_EPSILON } from "@/lib/captain/ledger/constants";
import type { LedgerPositionEvent } from "@/lib/captain/ledger/types";

export { POSITION_QTY_EPSILON };

export function unitCostForIncrease(
  event: Pick<LedgerPositionEvent, "price" | "amountEur">,
  absQty: number,
): number | null {
  if (event.price != null && Number.isFinite(event.price) && event.price > 0) {
    return event.price;
  }
  if (absQty > 0 && Number.isFinite(event.amountEur)) {
    return Math.abs(event.amountEur) / absQty;
  }
  return null;
}

export type AvgCostPosition = {
  quantity: number;
  avgCost: number | null;
  avgCostBase: number | null;
};

/**
 * Portfolio-base unit cost for a buy/increase.
 * Avoids double-counting Spesen when `amountEur` is already **Abrechnungsbetrag**
 * (settlement ≈ price×qty + fee) rather than **Kurswert** (gross ≈ price×qty).
 */
export function unitCostBaseForIncrease(
  event: Pick<LedgerPositionEvent, "price" | "amountEur" | "feeBase" | "fee">,
  absQty: number,
): number | null {
  if (absQty <= 0) return null;
  const amount = Math.abs(event.amountEur);
  if (!Number.isFinite(amount)) return null;
  const feeBase = event.feeBase ?? event.fee ?? 0;
  const totalBase = settlementAwareBaseTotal({
    amount,
    feeBase,
    price: event.price,
    absQty,
  });
  if (!Number.isFinite(totalBase)) return null;
  return totalBase / absQty;
}

/**
 * Gross vs settle fee folding for **portfolio-base** amounts.
 * `amount` / `feeBase` must be base currency. `price` is only safe when it is
 * also base (EUR books); native quote prices are rejected by the mismatch guard.
 *
 * @internal Exported for tests.
 */
export function settlementAwareBaseTotal(input: {
  amount: number;
  feeBase: number;
  price?: number | null;
  absQty: number;
}): number {
  const { amount, feeBase, price, absQty } = input;
  if (!(feeBase > 0) || !(absQty > 0)) return amount + Math.max(0, feeBase);
  if (price == null || !Number.isFinite(price) || price <= 0) {
    // No same-unit price: prefer amount as already-settled (VB amountEur /
    // Abrechnungsbetrag includes Spesen). Adding feeBase would double-count.
    return amount;
  }
  const gross = price * absQty;
  const settle = gross + feeBase;
  const denom = Math.max(
    Math.abs(gross),
    Math.abs(settle),
    Math.abs(amount),
    1,
  );
  const relGross = Math.abs(amount - gross) / denom;
  const relSettle = Math.abs(amount - settle) / denom;
  // Native price × qty vs base amountEur (FX books) — not comparable.
  // Same-currency Kurswert/settle match within ~2%; FX mismatches are often
  // ~5–15%+. Prefer amount (VB amountEur = settle) and do not re-add feeBase.
  if (relGross > 0.05 && relSettle > 0.05) {
    return amount;
  }
  // Prefer settlement match when clearly closer (VB Abrechnungsbetrag).
  if (relSettle <= 0.02 && relSettle < relGross) return amount;
  // Clear gross/Kurswert — fold fee once.
  if (relGross <= 0.02) return amount + feeBase;
  // Ambiguous: if amount is already above gross by most of the fee, treat as settle.
  if (amount >= gross + feeBase * 0.5) return amount;
  return amount + feeBase;
}

/** Apply a quantity increase with average-cost accounting (fees folded into cost). */
export function applyAvgCostIncrease(
  position: AvgCostPosition,
  event: Pick<LedgerPositionEvent, "price" | "amountEur" | "fee" | "feeBase">,
  absQty: number,
): AvgCostPosition {
  const unitCost = unitCostForIncrease(event, absQty);
  const unitCostBase = unitCostBaseForIncrease(event, absQty);
  const fee = event.fee ?? 0;

  const quantity = position.quantity + absQty;

  let avgCost = position.avgCost;
  if (unitCost != null) {
    const priorCost = position.quantity * (position.avgCost ?? 0);
    avgCost =
      quantity > 0 ? (priorCost + absQty * unitCost + fee) / quantity : null;
  }

  let avgCostBase = position.avgCostBase;
  if (unitCostBase != null) {
    const priorBase = position.quantity * (position.avgCostBase ?? 0);
    avgCostBase =
      quantity > 0 ? (priorBase + absQty * unitCostBase) / quantity : null;
  }

  return { quantity, avgCost, avgCostBase };
}

/** Apply a quantity decrease; resets avg cost when position closes. */
export function applyAvgCostDecrease(
  position: AvgCostPosition,
  absQty: number,
): AvgCostPosition {
  const quantity = position.quantity - absQty;
  if (quantity <= POSITION_QTY_EPSILON) {
    return { quantity: 0, avgCost: null, avgCostBase: null };
  }
  return {
    quantity,
    avgCost: position.avgCost,
    avgCostBase: position.avgCostBase,
  };
}
