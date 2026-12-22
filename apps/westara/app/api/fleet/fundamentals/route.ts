import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getEquityFundamentals } from "@/lib/captain/fundamentals/fundamentals-service";
import { assetClassSupportsFundamentals } from "@/lib/captain/fundamentals/fundamentals-shared";

export const dynamic = "force-dynamic";

/**
 * Live (or refreshed) equity fundamentals for Fleet position detail.
 * Separate from GET /api/fleet/position so charts/trades never wait on vendors.
 */
export async function GET(request: Request) {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const { searchParams } = new URL(request.url);
  const symbol = searchParams.get("symbol");
  const assetClass = searchParams.get("assetClass");
  const pricingTicker = searchParams.get("pricingTicker");

  if (!symbol || !assetClass) {
    return NextResponse.json(
      { error: "symbol and assetClass required" },
      { status: 400 },
    );
  }

  if (!assetClassSupportsFundamentals(assetClass)) {
    return NextResponse.json({ fundamentals: null });
  }

  const fundamentals = await getEquityFundamentals({
    symbol,
    assetClass,
    pricingTicker,
    userId,
    mode: "live",
  });

  return NextResponse.json({ fundamentals });
}
