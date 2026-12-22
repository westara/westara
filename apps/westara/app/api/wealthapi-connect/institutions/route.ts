import { NextResponse } from "next/server";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { respondWealthapiConnectFailure } from "@/lib/captain/wealthapi-connect/wealthapi-connect-route-error";
import { listWealthapiPickerInstitutions } from "@/lib/captain/wealthapi-connect/wealthapi-connect-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const institutions = await listWealthapiPickerInstitutions();
    return NextResponse.json({ institutions, requestId });
  } catch (err) {
    return respondWealthapiConnectFailure(err, {
      requestId,
      userId,
      route: "wealthapi_connect.institutions",
    });
  }
}
