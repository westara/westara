import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";

/** Per-person household-contracts module — visibility, not a new tarif. */

/**
 * Stored `user_settings.contracts_enabled` default. The column is not the
 * product gate: Household and All follow the tarif, Wealth stays off.
 */
export const DEFAULT_CONTRACTS_ENABLED = false;

export const CONTRACTS_NAV_HREF = "/budget/contracts";

export function normalizeContractsEnabled(
  value: boolean | null | undefined,
): boolean {
  return value === true;
}

/**
 * Household (`household`) and All (`unified`) show Contracts when the tarif
 * includes `household_contracts`. Wealth hides the household chapter, so
 * Contracts stays off. A stored off is the column default and is not a gate.
 */
export function resolveContractsModuleEnabled(input: {
  focus: CaptainFocus;
  entitled: boolean;
}): boolean {
  if (input.focus === "portfolio") return false;
  return input.entitled;
}

/**
 * Sidebar flag after the first paint.
 * Wealth stays off. A loaded tarif wins over the server prop so a focus
 * change or a late entitlement snapshot can show Contracts. Until that
 * snapshot exists, keep the server flag (SaaS first paint).
 */
export function resolveContractsNavEnabled(input: {
  focus: CaptainFocus;
  entitled: boolean | null;
  serverEnabled: boolean;
}): boolean {
  if (input.focus === "portfolio") return false;
  if (input.entitled === null) {
    return normalizeContractsEnabled(input.serverEnabled);
  }
  return input.entitled;
}

/** Drop the Household contracts item when the module is off. */
export function filterContractsNavGroups<
  T extends { items: { href: string }[] },
>(groups: T[], enabled: boolean): T[] {
  if (normalizeContractsEnabled(enabled)) return groups;
  return groups.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.href !== CONTRACTS_NAV_HREF),
  }));
}
