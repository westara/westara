import { NextResponse } from "next/server";

import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getRadarFleetScan } from "@/lib/captain/radar";
import { radarPreviewForbiddenResponse } from "@/lib/captain/radar/radar-preview-access";

/** Read-only Radar scan snapshot (no momentum recompute). Staff preview only. */
export async function GET() {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  const forbidden = await radarPreviewForbiddenResponse(userId);
  if (forbidden) return forbidden;

  const { meta } = await getRadarFleetScan(userId);

  return NextResponse.json({
    ok: true,
    scannedCount: meta.scannedCount,
    hasScannableHoldings: meta.scannedCount > 0,
    hasFleetData: meta.hasFleetData,
  });
}
