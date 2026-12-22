import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import {
  GtmServiceError,
  gtmErrorHttpStatus,
  gtmErrorMessage,
  setOfferStatus,
  updateOffer,
} from "@/lib/billing/gtm-service";
import { isGtmOfferStatus } from "@/lib/billing/gtm-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import {
  billingOfferStatusSchema,
  billingOfferUpsertSchema,
} from "@/lib/validations/billing-gtm";

type RouteContext = { params: Promise<{ offerId: string }> };

/** Update offer fields (does not change status). */
export async function PATCH(req: Request, context: RouteContext) {
  const requestId = resolveRequestId(req);
  const userId = await requireOpsApiAccess("billing:manage_gtm", {
    requestId,
  });
  if (userId instanceof Response) return userId;

  const { offerId } = await context.params;
  if (!offerId?.trim()) {
    return Response.json({ error: "Missing offer id" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const bodyKeys =
    body && typeof body === "object" ? Object.keys(body as object) : [];
  const asStatus = billingOfferStatusSchema.safeParse(body);
  if (asStatus.success && bodyKeys.length === 1 && bodyKeys[0] === "status") {
    const nextStatus = asStatus.data.status;
    if (!isGtmOfferStatus(nextStatus)) {
      return Response.json({ error: "Invalid status" }, { status: 400 });
    }
    if (nextStatus === "live") {
      const publisher = await requireOpsApiAccess("billing:publish_gtm", {
        requestId,
      });
      if (publisher instanceof Response) return publisher;
      try {
        const offer = await setOfferStatus(offerId, nextStatus, publisher);
        await recordOperatorAudit({
          actorUserId: publisher,
          action: "ops.gtm_offer_status",
          metadata: { offerId, status: nextStatus, slug: offer.slug },
        });
        return Response.json({ offer });
      } catch (err) {
        if (err instanceof GtmServiceError) {
          return Response.json(
            { error: gtmErrorMessage(err.message) },
            { status: gtmErrorHttpStatus(err.message) },
          );
        }
        return mapApiError(err, {
          route: "ops.billing.gtm.offers.status",
          requestId,
          fallbackMessage: "Could not update offer status",
        });
      }
    }

    try {
      const offer = await setOfferStatus(offerId, nextStatus, userId);
      await recordOperatorAudit({
        actorUserId: userId,
        action: "ops.gtm_offer_status",
        metadata: { offerId, status: nextStatus, slug: offer.slug },
      });
      return Response.json({ offer });
    } catch (err) {
      if (err instanceof GtmServiceError) {
        return Response.json(
          { error: gtmErrorMessage(err.message) },
          { status: gtmErrorHttpStatus(err.message) },
        );
      }
      return mapApiError(err, {
        route: "ops.billing.gtm.offers.status",
        requestId,
        fallbackMessage: "Could not update offer status",
      });
    }
  }

  const parsed = billingOfferUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid offer", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const offer = await updateOffer(offerId, parsed.data);
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.gtm_offer_updated",
      metadata: { offerId, slug: offer.slug, planId: offer.planId },
    });
    return Response.json({ offer });
  } catch (err) {
    if (err instanceof GtmServiceError) {
      return Response.json(
        { error: gtmErrorMessage(err.message) },
        { status: gtmErrorHttpStatus(err.message) },
      );
    }
    return mapApiError(err, {
      route: "ops.billing.gtm.offers.update",
      requestId,
      fallbackMessage: "Could not update offer",
    });
  }
}
