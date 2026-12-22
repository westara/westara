import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { applyAccountMerge } from "@/lib/captain/accounts/account-merge";
import { listOpenAccountMerges } from "@/lib/captain/accounts/account-merge-query";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

const resolutionSchema = z.enum(["keep_both", "drop_incoming"]);

const bodySchema = z
  .object({
    keepAccountId: z.string().uuid(),
    dropAccountId: z.string().uuid(),
    resolutions: z.record(z.string(), resolutionSchema).optional(),
  })
  .strict();

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const batches = await listOpenAccountMerges(userId);
    return NextResponse.json({ batches });
  } catch (err) {
    return mapApiError(err, {
      requestId,
      userId,
      route: "accounts.merge.list",
    });
  }
}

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
    const result = await applyAccountMerge({
      actorUserId: userId,
      keepAccountId: body.keepAccountId,
      dropAccountId: body.dropAccountId,
      resolutions: body.resolutions ?? {},
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return mapApiError(err, { requestId, userId, route: "accounts.merge" });
  }
}
