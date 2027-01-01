import { NextResponse } from "next/server";

import { RECENT_SIGN_IN_REQUIRED } from "@/lib/api/domain-error-catalog-shared";
import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import {
  clearOauthLinkIntentCookie,
  setOauthLinkIntentCookie,
} from "@/lib/auth/connected-accounts";
import type { OauthUnlinkProvider } from "@/lib/auth/oauth-unlink-policy-shared";
import { recentPersonProof } from "@/lib/auth/passkey-step-up";
import { getApiUserId, getSession } from "@/lib/auth/session";

function parseProvider(raw: unknown): OauthUnlinkProvider | null {
  return raw === "google" || raw === "apple" ? raw : null;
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
      { error: "Invalid JSON.", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }
  const provider = parseProvider(
    json && typeof json === "object" && "provider" in json
      ? (json as { provider?: unknown }).provider
      : null,
  );
  if (!provider) {
    return jsonApiError(
      { error: "Choose Google or Apple.", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  try {
    // A connected login is a new way in: an old open session is not enough.
    const session = await getSession();
    await recentPersonProof({ userId, session }).spend();
    await setOauthLinkIntentCookie({ userId, sid: session?.sid, provider });
    return NextResponse.json({ ok: true, provider });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.connected-accounts.link",
      userId,
      requestId,
      domainMessages: { RECENT_SIGN_IN_REQUIRED },
      fallbackMessage: "Could not start connecting.",
    });
  }
}

export async function DELETE(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    await clearOauthLinkIntentCookie();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.connected-accounts.link.clear",
      userId,
      requestId,
      fallbackMessage: "Could not cancel connecting.",
    });
  }
}
