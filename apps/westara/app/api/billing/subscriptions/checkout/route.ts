import { NextResponse } from "next/server";
import { ZodError, type z } from "zod";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { parseVercelGeo } from "@/lib/auth/captain-session-shared";
import { getApiUserId } from "@/lib/auth/session";
import { normalizeBillingCheckoutSource } from "@/lib/billing/billing-analytics";
import { mapBillingSubscriptionRouteError } from "@/lib/billing/billing-route-errors";
import { createBtcpaySubscriptionCheckout } from "@/lib/billing/btcpay-invoices";
import { createSubscriptionCheckoutSession } from "@/lib/billing/subscriptions";
import { subscriptionCheckoutSchema } from "@/lib/validations/billing";

function isWithdrawalConsentZodIssue(error: ZodError): boolean {
  return error.issues.some((issue) => {
    const key = issue.path[0];
    return (
      key === "requestEarlyPerformance" || key === "acknowledgeLossOfWithdrawal"
    );
  });
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof subscriptionCheckoutSchema>;
  try {
    body = subscriptionCheckoutSchema.parse(await request.json());
  } catch (error) {
    if (error instanceof ZodError && isWithdrawalConsentZodIssue(error)) {
      return jsonApiError(
        {
          error: "WITHDRAWAL_CONSENT_REQUIRED",
          code: "WITHDRAWAL_CONSENT_REQUIRED",
          requestId,
        },
        400,
      );
    }
    return jsonApiError(
      {
        error: "Invalid subscription request.",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  const withdrawalConsent = {
    requestEarlyPerformance: body.requestEarlyPerformance,
    acknowledgeLossOfWithdrawal: body.acknowledgeLossOfWithdrawal,
  };
  const ossIpCountry = parseVercelGeo(request.headers).country;

  try {
    if (body.paymentMethod === "btcpay") {
      const result = await createBtcpaySubscriptionCheckout(userId, body.plan, {
        source: normalizeBillingCheckoutSource(body.source),
        kind: "checkout",
        withdrawalConsent,
        ossIpCountry,
      });
      return NextResponse.json({
        ok: true,
        url: result.url,
        invoiceId: result.invoiceId,
        paymentMethod: "btcpay",
        requestId,
      });
    }

    const result = await createSubscriptionCheckoutSession(userId, body.plan, {
      source: normalizeBillingCheckoutSource(body.source),
      offerSlug: body.offer,
      preferInterval: body.interval,
      promoCode: body.promo,
      couponId: body.coupon,
      withdrawalConsent,
      ossIpCountry,
    });
    if (result.mode === "upgraded") {
      return NextResponse.json({
        ok: true,
        upgraded: true,
        planId: result.planId,
        change: result.change,
        trialEnded: result.trialEnded,
        requestId,
      });
    }
    if (result.mode === "payment_method_required") {
      // Trial → Familie needs a card first; client sends them to the portal.
      return NextResponse.json({
        ok: true,
        paymentMethodRequired: true,
        url: result.url,
        paymentMethod: "stripe",
        requestId,
      });
    }
    return NextResponse.json({
      ok: true,
      url: result.url,
      paymentMethod: "stripe",
      requestId,
    });
  } catch (error) {
    return mapBillingSubscriptionRouteError(error, {
      requestId,
      userId,
      route: "billing.subscriptions.checkout",
      fallbackMessage: "Checkout failed.",
    });
  }
}
