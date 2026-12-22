import { NextResponse } from "next/server";
import { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { bulkDeleteLogbookTransactions } from "@/lib/captain/reports/logbook-transactions";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";

const bodySchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(500),
});

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    await assertCanWriteCaptainData(userId);
    const json: unknown = await request.json();
    const body = bodySchema.parse(json);
    const personFilter = personFilterFromRequestUrl(request.url);
    const deleted = await bulkDeleteLogbookTransactions(
      userId,
      body.ids,
      personFilter,
    );
    const rowOwner =
      personFilter.kind === "person" ? personFilter.userId : userId;
    const { revalidateFleetBridgeCachesForActorAndOwner } = await import(
      "@/lib/captain/fleet/invalidate-fleet-caches"
    );
    await revalidateFleetBridgeCachesForActorAndOwner(userId, rowOwner);
    return NextResponse.json({ ok: true, deleted });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "logbook.transactions.bulk_delete",
      userId,
      requestId,
      fallbackMessage: "Could not delete transactions.",
    });
  }
}
