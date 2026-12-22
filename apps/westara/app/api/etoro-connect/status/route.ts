import { NextResponse } from "next/server";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  isEtoroConnectNewConnectsEnabled,
  isEtoroConnectSyncEnabled,
} from "@/lib/captain/etoro-connect/etoro-connect-enabled";
import { respondEtoroConnectFailure } from "@/lib/captain/etoro-connect/etoro-connect-route-error";
import {
  getEtoroConnectForAccount,
  listEtoroConnectForActor,
} from "@/lib/captain/etoro-connect/etoro-connect-service";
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
  const enabled = isEtoroConnectNewConnectsEnabled();
  const syncEnabled = isEtoroConnectSyncEnabled();

  try {
    if (accountId) {
      const connection = await getEtoroConnectForAccount(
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

    const connections = await listEtoroConnectForActor(userId, personFilter);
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
    return respondEtoroConnectFailure(err, {
      requestId,
      userId,
      route: "etoro_connect.status",
    });
  }
}
