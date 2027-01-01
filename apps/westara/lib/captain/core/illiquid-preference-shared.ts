/** Per-person illiquid-assets module — visibility gate, not entitlement. */

import {
  type CaptainFocus,
  normalizeCaptainFocus,
} from "@/lib/captain/core/captain-focus-shared";

export const DEFAULT_ILLIQUID_ENABLED = false;

/**
 * Vermögen (`portfolio`) starts with Sachwerte on.
 * Entering that focus turns the module on. Leaving it does not turn it off.
 * Staying on Vermögen does not overwrite an explicit off.
 */
export function shouldEnableIlliquidOnFocusChange(input: {
  nextFocus: string | null | undefined;
  previousFocus: string | null | undefined;
}): boolean {
  const next: CaptainFocus = normalizeCaptainFocus(input.nextFocus);
  const previous: CaptainFocus = normalizeCaptainFocus(input.previousFocus);
  return next === "portfolio" && previous !== "portfolio";
}

export function normalizeIlliquidEnabled(
  value: boolean | null | undefined,
): boolean {
  return value === true;
}

/**
 * Effective Sachwerte visibility/contribution state.
 * - Unentitled plans (Free, self-host): always false, keeping stored data untouched.
 * - Entitled plans (Solo, Family, trial): ON by default unless explicitly switched off.
 */
export function resolveIlliquidModuleEnabled(input: {
  entitled: boolean;
  preference?: boolean | null;
}): boolean {
  if (!input.entitled) return false;
  return input.preference !== false;
}

export function illiquidModuleAllowsContribution(enabled: boolean): boolean {
  return normalizeIlliquidEnabled(enabled);
}

export const ILLIQUID_NAV_HREF = "/accounts?view=illiquid";

/** Drop the Portfolio illiquid item when the module is off. */
export function filterIlliquidNavGroups<
  T extends { items: { href: string }[] },
>(groups: T[], enabled: boolean): T[] {
  if (normalizeIlliquidEnabled(enabled)) return groups;
  return groups.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.href !== ILLIQUID_NAV_HREF),
  }));
}
