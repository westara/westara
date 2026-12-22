import "server-only";

import { jsonError } from "@/lib/auth/api-response";
import { isStaffUser } from "@/lib/ops/staff-roles";

/**
 * Radar is coming soon — ops staff only (`staff_roles` + legacy ADMIN_USER_IDS).
 * Fail-closed on DB errors so a staff lookup blip never opens the preview.
 *
 * **Chrome lag:** `CaptainRadarAccessProvider` is set in the captain layout
 * (sticky across soft navigations). Mid-session staff grant/revoke updates
 * page + API gates immediately, but nav/palette flags need a hard navigation
 * or `router.refresh()`. Not a security hole — only chrome lag.
 */
export async function canAccessRadarPreviewServer(
  userId: string,
): Promise<boolean> {
  return isStaffUser(userId).catch(() => false);
}

/**
 * Returns a 403 JSON response when the user is outside Radar staff preview.
 * Returns `null` when access is allowed.
 */
export async function radarPreviewForbiddenResponse(
  userId: string,
  requestId?: string,
) {
  if (await canAccessRadarPreviewServer(userId)) return null;
  return jsonError("Radar is not available yet", 403, {
    code: "RADAR_PREVIEW_ONLY",
    requestId,
  });
}
