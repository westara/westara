/**
 * The math each calculator runs, in symbols. Language-neutral; the legend
 * that names the symbols is translated (`*.formulasLegend`). Keep these in
 * step with `fire-shared.ts`, `loan-shared.ts` and `investment-shared.ts`.
 */
export const FIRE_FORMULAS = {
  target: "T = A ÷ w",
  gap: "G = max(0, T − W)",
  years: "W·(1+i)ⁿ + S·((1+i)ⁿ − 1) ÷ i = T",
  saving: "S = (T − W·(1+i)ⁿ) · i ÷ ((1+i)ⁿ − 1)",
} as const;

export const LOAN_FORMULAS = {
  payment: "A = P · i · (1+i)ⁿ ÷ ((1+i)ⁿ − 1)",
  split: "B · i  ·  A − B · i",
  duration: "n = −ln(1 − P · i ÷ A) ÷ ln(1+i)",
} as const;

export const INVESTMENT_FORMULAS = {
  financing: "D = C · s  ·  E = C − D  ·  F = D · f",
  flows: "CF₀ = −(E + F)  ·  CFₜ = I₁ · (1+g)ᵗ⁻¹ + R − Lₜ",
  npv: "V = Σ CFₜ ÷ (1+k)ᵗ",
  wacc: "WACC = (E ÷ C) · k_E + (D ÷ C) · i_D · (1 − τ)",
  irr: "Σ CFₜ ÷ (1+r)ᵗ = 0",
  payback: "min t : CF₀ + … + CFₜ ≥ 0",
} as const;
