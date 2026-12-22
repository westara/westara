import { NextResponse } from "next/server";
import { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  planLogbookRestoreForUser,
  restoreLogbookFromPayload,
} from "@/lib/captain/reports/logbook-restore";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import { consumeUserRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Reject oversized restore bodies before JSON.parse (memory guard). */
export const LOGBOOK_RESTORE_MAX_BODY_BYTES = 25 * 1024 * 1024;

const bodySchema = z.object({
  dryRun: z.boolean().optional().default(true),
  payload: z.unknown(),
});

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const contentLength = request.headers.get("content-length");
  if (contentLength) {
    const bytes = Number(contentLength);
    if (Number.isFinite(bytes) && bytes > LOGBOOK_RESTORE_MAX_BODY_BYTES) {
      return NextResponse.json(
        {
          error:
            "Restore file is too large. Max upload is 25 MB — split the export or use CSV import.",
          code: "RESTORE_TOO_LARGE",
          requestId,
        },
        { status: 413 },
      );
    }
  }

  let body: z.infer<typeof bodySchema>;
  try {
    const rawText = await request.text();
    if (rawText.length > LOGBOOK_RESTORE_MAX_BODY_BYTES) {
      return NextResponse.json(
        {
          error:
            "Restore file is too large. Max upload is 25 MB — split the export or use CSV import.",
          code: "RESTORE_TOO_LARGE",
          requestId,
        },
        { status: 413 },
      );
    }
    body = bodySchema.parse(JSON.parse(rawText) as unknown);
  } catch (err) {
    return mapApiError(err, {
      route: "logbook.restore",
      userId,
      requestId,
      fallbackMessage: "Invalid restore payload",
    });
  }

  try {
    await consumeUserRateLimit(userId, "import_workbook");

    const personFilter = personFilterFromRequestUrl(request.url);
    if (body.dryRun) {
      const plan = await planLogbookRestoreForUser(
        userId,
        body.payload,
        personFilter,
      );
      return NextResponse.json({
        ok: true,
        dryRun: true,
        plan,
        accountsCreated: 0,
        transactionsImported: 0,
        transactionsSkipped: plan.skipDuplicate + plan.skipInvalid,
      });
    }

    await assertCanWriteCaptainData(userId);
    const result = await restoreLogbookFromPayload(
      userId,
      body.payload,
      {
        dryRun: false,
      },
      personFilter,
    );

    const rowOwner =
      personFilter.kind === "person" ? personFilter.userId : userId;
    const { revalidateFleetBridgeCachesForActorAndOwner } = await import(
      "@/lib/captain/fleet/invalidate-fleet-caches"
    );
    await revalidateFleetBridgeCachesForActorAndOwner(userId, rowOwner);

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_RESTORE_PAYLOAD") {
      return NextResponse.json(
        {
          error:
            "Unrecognized file. Use a Westara logbook JSON export or full data export.",
          code: "INVALID_RESTORE_PAYLOAD",
          requestId,
        },
        { status: 400 },
      );
    }
    if (error instanceof Error && error.message === "RESTORE_TOO_LARGE") {
      return NextResponse.json(
        {
          error:
            "Restore file is too large. Split the export or use CSV import for very large ledgers (max 50,000 transactions).",
          code: "RESTORE_TOO_LARGE",
          requestId,
        },
        { status: 413 },
      );
    }
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "logbook.restore",
      userId,
      requestId,
      fallbackMessage: "Restore failed",
    });
  }
}
