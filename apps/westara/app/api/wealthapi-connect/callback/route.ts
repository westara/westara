import { NextResponse } from "next/server";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { getApiUserId } from "@/lib/auth/session";
import { completeWealthapiCallback } from "@/lib/captain/wealthapi-connect/wealthapi-connect-service";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function originFrom(request: Request): string {
  const url = new URL(request.url);
  return (
    process.env.NEXTAUTH_URL ??
    process.env.AUTH_URL ??
    `${url.protocol}//${url.host}`
  ).replace(/\/$/, "");
}

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  const url = new URL(request.url);
  const ref = url.searchParams.get("ref") ?? "";
  const match = /^wa\.([0-9a-f-]{36})$/i.exec(ref.trim());
  const origin = originFrom(request);
  if (!userId || !match?.[1]) {
    return NextResponse.redirect(`${origin}/accounts`);
  }
  try {
    const done = await completeWealthapiCallback(match[1], userId);
    return NextResponse.redirect(
      `${origin}/accounts?wealthapiMap=${encodeURIComponent(done.connectionId)}`,
    );
  } catch (err) {
    logger.warn("wealthapi_connect.callback_failed", {
      requestId,
      message: err instanceof Error ? err.message : "error",
    });
    return NextResponse.redirect(`${origin}/accounts?wealthapi=error`);
  }
}
