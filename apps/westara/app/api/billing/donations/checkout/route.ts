import { NextResponse } from "next/server";
import type { z } from "zod";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { mapBillingDonationRouteError } from "@/lib/billing/billing-route-errors";
import { createDonationCheckoutSession } from "@/lib/billing/donations";
import { donationCheckoutSchema } from "@/lib/validations/billing";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof donationCheckoutSchema>;
  try {
    body = donationCheckoutSchema.parse(await request.json());
  } catch {
    return jsonApiError(
      {
        error: "Invalid donation request.",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  try {
    const result = await createDonationCheckoutSession(
      userId,
      body.kind,
      body.amountCents,
    );
    return NextResponse.json({ ok: true, ...result, requestId });
  } catch (error) {
    return mapBillingDonationRouteError(error, {
      requestId,
      userId,
      route: "billing.donations.checkout",
      fallbackMessage: "Checkout failed.",
    });
  }
}
