import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { isGtmCampaignSurface } from "@/lib/billing/gtm-shared";
import { resolveSurfacePresentation } from "@/lib/billing/gtm-surface";
import type { GtmAudienceContext } from "@/lib/billing/gtm-surface-shared";
import { isSaasBillingPlanId } from "@/lib/billing/subscription-sync-shared";
import type { PlanId } from "@/lib/entitlements/catalog-shared";

/**
 * Resolve the active GTM campaign/offer for a product surface.
 * Authenticated captains only — used by Bridge CTAs and upgrade rescue.
 */
export async function GET(req: Request) {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const { searchParams } = new URL(req.url);
  const surfaceRaw = searchParams.get("surface")?.trim() ?? "";
  if (!isGtmCampaignSurface(surfaceRaw)) {
    return Response.json({ error: "Invalid surface" }, { status: 400 });
  }

  const planRaw = searchParams.get("planId")?.trim();
  const planId =
    planRaw && isSaasBillingPlanId(planRaw) ? (planRaw as PlanId) : null;
  const audience: GtmAudienceContext = {
    planId,
    subscriptionStatus: searchParams.get("subscriptionStatus")?.trim() || null,
    billingMode: searchParams.get("billingMode")?.trim() || null,
    memberCount: parseOptionalInt(searchParams.get("memberCount")),
    pendingInviteCount: parseOptionalInt(
      searchParams.get("pendingInviteCount"),
    ),
  };

  try {
    const presentation = await resolveSurfacePresentation(surfaceRaw, audience);
    return Response.json({ presentation });
  } catch (err) {
    console.error("[api/billing/gtm/surface]", err);
    return Response.json(
      { error: "Could not resolve surface presentation" },
      { status: 500 },
    );
  }
}

function parseOptionalInt(value: string | null): number | null {
  if (value == null || value.trim() === "") return null;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : null;
}
