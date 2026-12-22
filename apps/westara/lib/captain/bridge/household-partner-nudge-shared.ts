/** Family plan upgrade deep-link helpers (checkout source = partner_nudge). */

import type { GtmSurfacePresentation } from "@/lib/billing/gtm-surface-shared";

export const HOUSEHOLD_PARTNER_INVITE_HREF = "/settings/household";

export const HOUSEHOLD_PARTNER_UPGRADE_HREF =
  "/settings/billing?plan=family&source=partner_nudge";

export function resolvePartnerNudgeUpgradeHref(
  gtm?: GtmSurfacePresentation | null,
): string {
  return gtm?.upgradeHref?.trim() || HOUSEHOLD_PARTNER_UPGRADE_HREF;
}
