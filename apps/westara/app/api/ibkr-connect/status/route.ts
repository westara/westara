import { NextResponse } from "next/server";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  isIbkrConnectNewConnectsEnabled,
  isIbkrConnectSyncEnabled,
} from "@/lib/captain/ibkr-connect/ibkr-connect-enabled";
import { respondIbkrConnectFailure } from "@/lib/captain/ibkr-connect/ibkr-connect-route-error";
import {
  getIbkrConnectForAccount,
  listIbkrConnectForActor,
} from "@/lib/captain/ibkr-connect/ibkr-connect-service";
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
  const enabled = isIbkrConnectNewConnectsEnabled();
  const syncEnabled = isIbkrConnectSyncEnabled();

  try {
    if (accountId) {
      const connection = await getIbkrConnectForAccount(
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

    const connections = await listIbkrConnectForActor(userId, personFilter);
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
    return respondIbkrConnectFailure(err, {
      requestId,
      userId,
      route: "ibkr_connect.status",
    });
  }
}
