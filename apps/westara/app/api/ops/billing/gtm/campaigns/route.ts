import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import {
  createCampaign,
  GtmServiceError,
  gtmErrorHttpStatus,
  gtmErrorMessage,
} from "@/lib/billing/gtm-service";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { billingCampaignUpsertSchema } from "@/lib/validations/billing-gtm";

/** Create a draft marketing campaign. */
export async function POST(req: Request) {
  const requestId = resolveRequestId(req);
  const userId = await requireOpsApiAccess("billing:manage_gtm", {
    requestId,
  });
  if (userId instanceof Response) return userId;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = billingCampaignUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid campaign", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const campaign = await createCampaign(parsed.data);
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.gtm_campaign_created",
      metadata: {
        campaignId: campaign.id,
        slug: campaign.slug,
        surfaces: campaign.surfaces,
      },
    });
    return Response.json({ campaign }, { status: 201 });
  } catch (err) {
    if (err instanceof GtmServiceError) {
      return Response.json(
        { error: gtmErrorMessage(err.message) },
        { status: gtmErrorHttpStatus(err.message) },
      );
    }
    return mapApiError(err, {
      route: "ops.billing.gtm.campaigns.create",
      requestId,
      fallbackMessage: "Could not create campaign",
    });
  }
}
