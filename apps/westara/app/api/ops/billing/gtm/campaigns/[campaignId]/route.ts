import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import {
  GtmServiceError,
  gtmErrorHttpStatus,
  gtmErrorMessage,
  setCampaignStatus,
  updateCampaign,
} from "@/lib/billing/gtm-service";
import { isGtmCampaignStatus } from "@/lib/billing/gtm-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import {
  billingCampaignStatusSchema,
  billingCampaignUpsertSchema,
} from "@/lib/validations/billing-gtm";

type RouteContext = { params: Promise<{ campaignId: string }> };

/** Update campaign fields or status. */
export async function PATCH(req: Request, context: RouteContext) {
  const requestId = resolveRequestId(req);
  const userId = await requireOpsApiAccess("billing:manage_gtm", {
    requestId,
  });
  if (userId instanceof Response) return userId;

  const { campaignId } = await context.params;
  if (!campaignId?.trim()) {
    return Response.json({ error: "Missing campaign id" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const bodyKeys =
    body && typeof body === "object" ? Object.keys(body as object) : [];
  const asStatus = billingCampaignStatusSchema.safeParse(body);
  if (asStatus.success && bodyKeys.length === 1 && bodyKeys[0] === "status") {
    const nextStatus = asStatus.data.status;
    if (!isGtmCampaignStatus(nextStatus)) {
      return Response.json({ error: "Invalid status" }, { status: 400 });
    }

    if (nextStatus === "live" || nextStatus === "scheduled") {
      const publisher = await requireOpsApiAccess("billing:publish_gtm", {
        requestId,
      });
      if (publisher instanceof Response) return publisher;
      try {
        const campaign = await setCampaignStatus(
          campaignId,
          nextStatus,
          publisher,
        );
        await recordOperatorAudit({
          actorUserId: publisher,
          action: "ops.gtm_campaign_status",
          metadata: {
            campaignId,
            status: nextStatus,
            slug: campaign.slug,
            effectiveStatus: campaign.effectiveStatus,
          },
        });
        return Response.json({ campaign });
      } catch (err) {
        if (err instanceof GtmServiceError) {
          return Response.json(
            { error: gtmErrorMessage(err.message) },
            { status: gtmErrorHttpStatus(err.message) },
          );
        }
        return mapApiError(err, {
          route: "ops.billing.gtm.campaigns.status",
          requestId,
          fallbackMessage: "Could not update campaign status",
        });
      }
    }

    try {
      const campaign = await setCampaignStatus(campaignId, nextStatus, userId);
      await recordOperatorAudit({
        actorUserId: userId,
        action: "ops.gtm_campaign_status",
        metadata: {
          campaignId,
          status: nextStatus,
          slug: campaign.slug,
          effectiveStatus: campaign.effectiveStatus,
        },
      });
      return Response.json({ campaign });
    } catch (err) {
      if (err instanceof GtmServiceError) {
        return Response.json(
          { error: gtmErrorMessage(err.message) },
          { status: gtmErrorHttpStatus(err.message) },
        );
      }
      return mapApiError(err, {
        route: "ops.billing.gtm.campaigns.status",
        requestId,
        fallbackMessage: "Could not update campaign status",
      });
    }
  }

  const parsed = billingCampaignUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid campaign", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const campaign = await updateCampaign(campaignId, parsed.data);
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.gtm_campaign_updated",
      metadata: {
        campaignId,
        slug: campaign.slug,
        surfaces: campaign.surfaces,
      },
    });
    return Response.json({ campaign });
  } catch (err) {
    if (err instanceof GtmServiceError) {
      return Response.json(
        { error: gtmErrorMessage(err.message) },
        { status: gtmErrorHttpStatus(err.message) },
      );
    }
    return mapApiError(err, {
      route: "ops.billing.gtm.campaigns.update",
      requestId,
      fallbackMessage: "Could not update campaign",
    });
  }
}
