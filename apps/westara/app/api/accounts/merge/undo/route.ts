import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { undoAccountMerge } from "@/lib/captain/accounts/account-merge";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    batchId: z.string().uuid(),
  })
  .strict();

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
    const result = await undoAccountMerge({
      actorUserId: userId,
      batchId: body.batchId,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return mapApiError(err, {
      requestId,
      userId,
      route: "accounts.merge.undo",
    });
  }
}
