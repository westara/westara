import { NextResponse } from "next/server";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  isWealthapiConnectNewConnectsEnabled,
  isWealthapiConnectSyncEnabled,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-enabled";
import { respondWealthapiConnectFailure } from "@/lib/captain/wealthapi-connect/wealthapi-connect-route-error";
import {
  getWealthapiConnectForAccount,
  listWealthapiConnectForActor,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-service";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  await ensurePlatformRuntimeSettingsLoaded();
  const personFilter = personFilterFromRequestUrl(request.url);
  const url = new URL(request.url);
  const accountId = url.searchParams.get("accountId");
  const enabled = isWealthapiConnectNewConnectsEnabled();
  const syncEnabled = isWealthapiConnectSyncEnabled();

  try {
    if (accountId) {
      const connection = await getWealthapiConnectForAccount(
        userId,
        accountId,
        personFilter,
      );
      return NextResponse.json({
        enabled,
        syncEnabled,
        connection,
        requestId,
      });
    }

    const connections = await listWealthapiConnectForActor(
      userId,
      personFilter,
    );
    return NextResponse.json({
      enabled,
      syncEnabled,
      connections,
      liveCount: connections.filter(
        (c) => c.status === "active" || c.status === "error",
      ).length,
      requestId,
    });
  } catch (err) {
    return respondWealthapiConnectFailure(err, {
      requestId,
      userId,
      route: "wealthapi_connect.status",
    });
  }
}
