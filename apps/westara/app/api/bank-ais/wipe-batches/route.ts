import { NextResponse } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { mapBankAisRouteError } from "@/lib/captain/bank-ais/bank-ais-route-errors";
import { listBankAisWipeBatches } from "@/lib/captain/bank-ais/bank-ais-wipe";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const batches = await listBankAisWipeBatches(
      userId,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ok: true, batches });
  } catch (err) {
    return mapBankAisRouteError(err, {
      requestId,
      userId,
      route: "bank_ais.wipe_batches.list",
    });
  }
}
