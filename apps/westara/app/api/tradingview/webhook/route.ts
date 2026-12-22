import { NextResponse } from "next/server";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  getTradingViewWebhookStatus,
  issueTradingViewWebhook,
  revokeTradingViewWebhook,
} from "@/lib/captain/tradingview/tradingview-service";
import { tradingViewPublicOrigin } from "@/lib/captain/tradingview/tradingview-token-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    const status = await getTradingViewWebhookStatus(userId);
    return NextResponse.json(status);
  } catch (error) {
    return mapApiError(error, {
      route: "tradingview.webhook.status",
      userId,
      requestId,
    });
  }
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    await assertCanWriteCaptainData(userId);
    const origin = tradingViewPublicOrigin({
      nextAuthUrl: process.env.NEXTAUTH_URL,
      authUrl: process.env.AUTH_URL,
    });
    const issued = await issueTradingViewWebhook(userId, origin);
    return NextResponse.json(issued);
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "tradingview.webhook.issue",
      userId,
      requestId,
    });
  }
}

export async function DELETE(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);
  try {
    await assertCanWriteCaptainData(userId);
    const status = await revokeTradingViewWebhook(userId);
    return NextResponse.json(status);
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapApiError(error, {
      route: "tradingview.webhook.revoke",
      userId,
      requestId,
    });
  }
}
