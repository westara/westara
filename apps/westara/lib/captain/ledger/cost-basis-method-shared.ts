/**
 * Portfolio cost-basis method (`profiles.cost_basis_method`).
 * Drives open Fleet projection, realized sell P&L, and closed rounds.
 * Default product path is **fifo** (German broker Einstand parity).
 * There is no Profile UI toggle yet — engine accepts `average` when set in DB.
 */

export type CostBasisMethod = "fifo" | "average";

/**
 * Normalize stored profile value. Schema default is `fifo`.
 * Unknown values fall back to fifo (bank-depot parity for DE captains).
 */
export function normalizeCostBasisMethod(raw?: string | null): CostBasisMethod {
  const value = (raw ?? "fifo").trim().toLowerCase();
  if (
    value === "average" ||
    value === "avg" ||
    value === "average_cost" ||
    value === "avg_cost"
  ) {
    return "average";
  }
  return "fifo";
}
