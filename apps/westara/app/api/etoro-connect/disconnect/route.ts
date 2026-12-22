import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { respondEtoroConnectFailure } from "@/lib/captain/etoro-connect/etoro-connect-route-error";
import { disconnectEtoro } from "@/lib/captain/etoro-connect/etoro-connect-service";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  accountId: z.string().uuid(),
  wipeImportedHistory: z.boolean().optional(),
});

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch {
    return jsonApiError(
      { error: "Invalid body", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    await assertCanWriteCaptainData(userId);
    const result = await disconnectEtoro(
      userId,
      body.accountId,
      { wipeImportedHistory: body.wipeImportedHistory === true },
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({
      ok: true,
      wipedImports: result.wipedImports,
      requestId,
    });
  } catch (err) {
    return respondEtoroConnectFailure(err, {
      requestId,
      userId,
      route: "etoro_connect.disconnect",
    });
  }
}
