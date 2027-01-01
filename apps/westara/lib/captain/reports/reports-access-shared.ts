import type {
  EntitlementSnapshot,
  FeatureKey,
} from "@/lib/entitlements/catalog-shared";
import { hasFeatureAccess } from "@/lib/entitlements/catalog-shared";

/**
 * Berichte (“Jahres- & Leistungsberichte” on /plans) are a paid feature:
 * Solo, Familie and the active signup trial. Free sees a calm upsell.
 * Non-SaaS deployments (Sovereign / self-hosted) keep every report.
 */
export const REPORTS_PLAN_FEATURE = "advanced_reports" satisfies FeatureKey;

export const REPORTS_HREF_PREFIX = "/reports";

/** Plan whose upgrade the reports gate offers first. */
export const REPORTS_UPSELL_PLAN = "solo" as const;

export function resolveReportsAccess(input: {
  saas: boolean;
  entitlements: EntitlementSnapshot | null;
}): boolean {
  if (!input.saas) return true;
  if (!input.entitlements) return false;
  return hasFeatureAccess(input.entitlements, REPORTS_PLAN_FEATURE);
}

export function isReportsHref(href: string): boolean {
  return (
    href === REPORTS_HREF_PREFIX || href.startsWith(`${REPORTS_HREF_PREFIX}/`)
  );
}

/**
 * The Berichte page itself opens on every plan: Free sees what is there and a
 * calm plan note. The single report pages stay locked.
 */
function isLockedReportHref(href: string): boolean {
  return isReportsHref(href) && href !== REPORTS_HREF_PREFIX;
}

/** Drop locked report pages (and a group left empty by that). */
export function filterReportsNavGroups<T extends { items: { href: string }[] }>(
  groups: T[],
  allowed: boolean,
): T[] {
  if (allowed) return groups;
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !isLockedReportHref(item.href)),
    }))
    .filter(
      (group, index) =>
        group.items.length > 0 || (groups[index]?.items.length ?? 0) === 0,
    );
}

export function filterReportsNavItems<T extends { href: string }>(
  items: T[],
  allowed: boolean,
): T[] {
  if (allowed) return items;
  return items.filter((item) => !isLockedReportHref(item.href));
}
