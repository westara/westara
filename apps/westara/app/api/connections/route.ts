import { NextResponse } from "next/server";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { loadConnectionCatalog } from "@/lib/captain/connections/connection-adapter";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const catalog = await loadConnectionCatalog(
      userId,
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ...catalog, requestId });
  } catch (err) {
    return mapApiError(err, {
      route: "connections.catalog",
      userId,
      requestId,
      fallbackMessage: "Could not load connections.",
    });
  }
}
