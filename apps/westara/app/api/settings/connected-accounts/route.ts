import { NextResponse } from "next/server";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import {
  listConnectedAccounts,
  unlinkConnectedAccount,
} from "@/lib/auth/connected-accounts";
import type { OauthUnlinkProvider } from "@/lib/auth/oauth-unlink-policy-shared";
import { getApiUserId } from "@/lib/auth/session";

const LAST_FACTOR_MAP = {
  LAST_SIGN_IN_FACTOR: {
    status: 409,
    message:
      "Add a password or keep another sign-in method before disconnecting.",
  },
  NOT_LINKED: { status: 404, message: "That account is not connected." },
} as const;

function parseProvider(raw: unknown): OauthUnlinkProvider | null {
  return raw === "google" || raw === "apple" ? raw : null;
}

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  try {
    const data = await listConnectedAccounts(userId);
    return NextResponse.json({ ok: true, ...data });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.connected-accounts.get",
      userId,
      requestId,
      fallbackMessage: "Could not load connected accounts.",
    });
  }
}

export async function DELETE(request: Request) {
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
    await unlinkConnectedAccount(userId, provider);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mapApiError(error, {
      route: "settings.connected-accounts.delete",
      userId,
      requestId,
      domainMessages: LAST_FACTOR_MAP,
      fallbackMessage: "Could not disconnect.",
    });
  }
}
