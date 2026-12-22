import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import {
  createOffer,
  GtmServiceError,
  gtmErrorHttpStatus,
  gtmErrorMessage,
} from "@/lib/billing/gtm-service";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { billingOfferUpsertSchema } from "@/lib/validations/billing-gtm";

/** Create a draft commercial offer. */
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

  const parsed = billingOfferUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid offer", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const offer = await createOffer(parsed.data);
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.gtm_offer_created",
      metadata: {
        offerId: offer.id,
        slug: offer.slug,
        planId: offer.planId,
      },
    });
    return Response.json({ offer }, { status: 201 });
  } catch (err) {
    if (err instanceof GtmServiceError) {
      return Response.json(
        { error: gtmErrorMessage(err.message) },
        { status: gtmErrorHttpStatus(err.message) },
      );
    }
    return mapApiError(err, {
      route: "ops.billing.gtm.offers.create",
      requestId,
      fallbackMessage: "Could not create offer",
    });
  }
}
