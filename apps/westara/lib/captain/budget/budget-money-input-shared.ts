/**
 * Shared money formatting for budget CRUD forms.
 *
 * CRITICAL: never use German thousands grouping with parseGermanNumberInput.
 * `formatNumberForGermanInput(1234)` → `"1.234"` → parse → `1.234` (wrong).
 * Use ungrouped decimals + parseGermanMoneyInput for EUR amounts.
 */

import {
  formatNumberForGermanInput,
  parseGermanMoneyInput,
} from "@/lib/captain/core/number-input-shared";

/**
 * Safe defaults for budget EUR amount fields (transactions, plan lines, rules).
 * Alias `BUDGET_PLANNED_INPUT_FORMAT` kept for call-site clarity — same digits today.
 */
export const BUDGET_MONEY_INPUT_FORMAT = {
  maxFractionDigits: 2,
  minFractionDigits: 2,
  grouping: false,
} as const;

/** @deprecated Prefer BUDGET_MONEY_INPUT_FORMAT — identical 2dp ungrouped EUR. */
export const BUDGET_PLANNED_INPUT_FORMAT = BUDGET_MONEY_INPUT_FORMAT;

export function formatBudgetMoneyInput(
  value: number | null | undefined,
): string {
  return formatNumberForGermanInput(value, BUDGET_MONEY_INPUT_FORMAT);
}

/**
 * Parse a budget money field. Returns null when empty or invalid.
 * Accepts ungrouped (`1234,56`) and grouped German money when users type it.
 */
export function parseBudgetMoneyInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = parseGermanMoneyInput(trimmed);
  if (n == null || !Number.isFinite(n)) return null;
  return n;
}

/** True when a re-format→parse cycle would corrupt whole-euro amounts ≥ 1000. */
export function budgetMoneyFormatRoundTrips(value: number): boolean {
  if (!Number.isFinite(value) || value <= 0) return false;
  const formatted = formatBudgetMoneyInput(value);
  const parsed = parseBudgetMoneyInput(formatted);
  return parsed != null && Math.abs(parsed - value) < 0.001;
}
