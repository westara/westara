/** Resolve the visible Me / person / All label for quiet chrome. */

export type HouseholdPersonFilterOption = {
  value: string;
  label: string;
};

/**
 * Label for the current `?person=` filter. `null` when the control is hidden
 * (solo shell / no options).
 */
export function labelForHouseholdPersonFilter(
  options: readonly HouseholdPersonFilterOption[],
  serialized: string,
): string | null {
  if (options.length === 0) return null;
  const allowed = new Set(options.map((option) => option.value));
  const value = allowed.has(serialized) ? serialized : "all";
  return options.find((option) => option.value === value)?.label ?? null;
}
