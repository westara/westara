import { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { getAccountsSettings } from "@/lib/captain/accounts/accounts-settings-query";
import { bankAisDisconnectUndoUntilIso } from "@/lib/captain/bank-ais/bank-ais-disconnect";
import { mapBankAisRouteError } from "@/lib/captain/bank-ais/bank-ais-route-errors";
import { listBankAisConnections } from "@/lib/captain/bank-ais/bank-ais-service";
import { bankAisVendorGroupRowsForDisconnect } from "@/lib/captain/bank-ais/bank-ais-shared";
import { previewBankAisWipeCounts } from "@/lib/captain/bank-ais/bank-ais-wipe";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { id } = await context.params;
  if (!id) {
    return jsonApiError(
      { error: "Missing id", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    const person = personFilterFromRequestUrl(request.url);
    const listed = await listBankAisConnections(userId, person);
    const origin = listed.find((row) => row.id === id);
    if (!origin) throw new Error("CONNECTION_NOT_FOUND");
    const group = bankAisVendorGroupRowsForDisconnect(origin, listed, {
      includeRevokedSiblings: true,
    });
    const accounts = await getAccountsSettings(userId, person);
    const byId = new Map(accounts.map((row) => [row.id, row.name]));
    const hostIds = [
      ...new Set(
        group
          .map((row) => row.accountId?.trim())
          .filter((accountId): accountId is string => Boolean(accountId)),
      ),
    ];
    const wipe = await previewBankAisWipeCounts(userId, id, person);
    const scheduledAt =
      group.find((row) => row.disconnectScheduledAt)?.disconnectScheduledAt ??
      null;
    return NextResponse.json({
      ok: true,
      bankName: origin.institutionName,
      accounts: hostIds.map((accountId) => ({
        id: accountId,
        name: byId.get(accountId) ?? accountId,
      })),
      cashCount: wipe.cashCount,
      logbookCount: wipe.logbookCount,
      disconnectScheduledAt: scheduledAt,
      undoUntil: bankAisDisconnectUndoUntilIso(scheduledAt),
      revoked: group.every((row) => row.status === "revoked"),
    });
  } catch (err) {
    return mapBankAisRouteError(err, {
      requestId,
      userId,
      route: "bank_ais.connections.safety_preview",
    });
  }
}
