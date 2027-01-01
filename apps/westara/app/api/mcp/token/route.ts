import { NextResponse } from "next/server";

import { mcpOauthFailureResponse } from "@/lib/api/mcp-oauth-failure";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import {
  exchangeMcpAuthorizationCode,
  refreshMcpAccessToken,
} from "@/lib/captain/mcp/mcp-oauth-server";
import {
  mcpAudienceMatches,
  mcpResourceUri,
} from "@/lib/captain/mcp/mcp-shared";

export const dynamic = "force-dynamic";

/**
 * OAuth 2.0 Token Endpoint.
 *
 * Public endpoint: the client authenticates with PKCE, not a client secret.
 * Both grant types are handled — authorization_code and refresh_token.
 */

/** Read a form-encoded or JSON body into a plain record. */
async function readBody(request: Request): Promise<Record<string, string>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const json = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(json)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  }
  const form = await request.formData();
  const out: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

/** OAuth error response. */
function tokenError(
  error: string,
  description: string,
  requestId: string,
  status = 400,
): NextResponse {
  return NextResponse.json(
    { error, error_description: description, requestId },
    { status, headers: { "cache-control": "no-store" } },
  );
}

export async function POST(request: Request): Promise<Response> {
  const requestId = resolveRequestId(request);
  if (!(await isMcpConnectorEnabled())) {
    return tokenError("invalid_request", "Not found.", requestId, 404);
  }
  const body = await readBody(request);
  const grantType = body.grant_type?.trim();
  const clientId = body.client_id?.trim() ?? "";
  if (!mcpAudienceMatches(body.resource)) {
    return tokenError(
      "invalid_target",
      "resource does not match this server.",
      requestId,
    );
  }
  const resource = body.resource?.trim() || mcpResourceUri();

  if (!clientId) {
    return tokenError("invalid_client", "client_id is required.", requestId);
  }

  if (grantType === "authorization_code") {
    const code = body.code?.trim() ?? "";
    const codeVerifier = body.code_verifier?.trim() ?? "";
    const redirectUri = body.redirect_uri?.trim() ?? "";
    if (!code || !codeVerifier) {
      return tokenError(
        "invalid_request",
        "code and code_verifier are required for the authorization_code grant.",
        requestId,
      );
    }
    let outcome: Awaited<ReturnType<typeof exchangeMcpAuthorizationCode>>;
    try {
      outcome = await exchangeMcpAuthorizationCode({
        code,
        clientId,
        codeVerifier,
        redirectUri,
        resource,
      });
    } catch (err) {
      return mcpOauthFailureResponse(err, requestId, "POST /api/mcp/token");
    }
    if (outcome.kind === "error") {
      return tokenError(outcome.error, outcome.description, requestId);
    }
    return NextResponse.json(outcome.response, {
      headers: { "cache-control": "no-store", pragma: "no-cache" },
    });
  }

  if (grantType === "refresh_token") {
    const refreshToken = body.refresh_token?.trim() ?? "";
    if (!refreshToken) {
      return tokenError(
        "invalid_request",
        "refresh_token is required for the refresh_token grant.",
        requestId,
      );
    }
    let outcome: Awaited<ReturnType<typeof refreshMcpAccessToken>>;
    try {
      outcome = await refreshMcpAccessToken({
        refreshToken,
        clientId,
        resource,
      });
    } catch (err) {
      return mcpOauthFailureResponse(err, requestId, "POST /api/mcp/token");
    }
    if (outcome.kind === "error") {
      return tokenError(outcome.error, outcome.description, requestId);
    }
    return NextResponse.json(outcome.response, {
      headers: { "cache-control": "no-store", pragma: "no-cache" },
    });
  }

  return tokenError(
    "unsupported_grant_type",
    "Supported grant types are authorization_code and refresh_token.",
    requestId,
  );
}
