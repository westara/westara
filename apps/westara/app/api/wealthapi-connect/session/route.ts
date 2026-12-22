import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { respondWealthapiConnectFailure } from "@/lib/captain/wealthapi-connect/wealthapi-connect-route-error";
import { startWealthapiSession } from "@/lib/captain/wealthapi-connect/wealthapi-connect-service";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { consumeUserRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z.object({
  accountId: z.string().uuid(),
  bankSlug: z.string().min(1).max(80),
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
    await consumeUserRateLimit(userId, "wealthapi_connect_session");
    await assertCanWriteCaptainData(userId);
    const session = await startWealthapiSession(
      userId,
      { accountId: body.accountId, bankSlug: body.bankSlug },
      personFilterFromRequestUrl(request.url),
    );
    return NextResponse.json({ ...session, requestId });
  } catch (err) {
    return respondWealthapiConnectFailure(err, {
      requestId,
      userId,
      route: "wealthapi_connect.session",
    });
  }
}
