import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { StripeModeNotConfiguredError } from "@/lib/billing/stripe-mode";
import { getSaasBillingPanel } from "@/lib/billing/subscriptions";

/**
 * Unset Stripe mode returns 200 so Tarif still renders the entitlement plan.
 * Checkout and the portal still return 503 for this code.
 * If the panel cannot be built, the body is an empty Stripe list and no plan.
 */
function stripeModeUnsetResponse() {
  return NextResponse.json({
    ok: true,
    stripeMode: null,
    subscriptions: [],
    panel: null,
  });
}

export async function GET() {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  try {
    const panel = await getSaasBillingPanel(userId);
    if (!panel) {
      return NextResponse.json(
        { error: "SaaS billing is not available for this household." },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, panel });
  } catch (error) {
    if (error instanceof StripeModeNotConfiguredError) {
      return stripeModeUnsetResponse();
    }
    throw error;
  }
}
