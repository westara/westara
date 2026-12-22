import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { mapBankAisRouteError } from "@/lib/captain/bank-ais/bank-ais-route-errors";
import { mergeBankAisDuplicateCash } from "@/lib/captain/bank-ais/bank-ais-service";
import { normalizeAisMergeDropIds } from "@/lib/captain/bank-ais/bank-ais-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    keepAccountId: z.string().uuid(),
    dropAccountId: z.string().uuid().optional(),
    dropAccountIds: z.array(z.string().uuid()).max(12).optional(),
  })
  .strict()
  .refine(
    (body) =>
      normalizeAisMergeDropIds({
        keepAccountId: body.keepAccountId,
        dropAccountId: body.dropAccountId,
        dropAccountIds: body.dropAccountIds,
      }).length > 0,
    { message: "dropAccountId required" },
  );

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid JSON", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await assertCanWriteCaptainData(userId);
    const body = bodySchema.parse(json);
    const result = await mergeBankAisDuplicateCash(
      userId,
      body.keepAccountId,
      normalizeAisMergeDropIds({
        keepAccountId: body.keepAccountId,
        dropAccountId: body.dropAccountId,
        dropAccountIds: body.dropAccountIds,
      }),
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return mapBankAisRouteError(err, {
      requestId,
      userId,
      route: "bank_ais.merge",
    });
  }
}
