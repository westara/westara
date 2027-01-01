import { NextResponse } from "next/server";

import { mcpOauthFailureResponse } from "@/lib/api/mcp-oauth-failure";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { getApiUserId } from "@/lib/auth/session";
import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import {
  type McpAuthorizationRequest,
  validateMcpAuthorizationRequest,
} from "@/lib/captain/mcp/mcp-oauth-server";
import { mcpPublicOrigin } from "@/lib/captain/mcp/mcp-shared";

export const dynamic = "force-dynamic";

/**
 * OAuth 2.0 Authorization Endpoint — first leg.
 *
 * Validates the request and hands the captain to the consent screen. The
 * consent screen re-validates the request when it grants, so the decision
 * always happens against the same parameters.
 */

export async function GET(request: Request): Promise<Response> {
  const requestId = resolveRequestId(request);
  if (!(await isMcpConnectorEnabled())) {
    return NextResponse.json(
      { error: "not_found", error_description: "Not found." },
      { status: 404 },
    );
  }
  const url = new URL(request.url);
  let userId: string | null;
  try {
    userId = await getApiUserId();
  } catch (err) {
    return mcpOauthFailureResponse(err, requestId, "GET /api/mcp/authorize");
  }

  const params: McpAuthorizationRequest = {
    clientId: url.searchParams.get("client_id")?.trim() ?? "",
    redirectUri: url.searchParams.get("redirect_uri")?.trim() ?? "",
    responseType: url.searchParams.get("response_type")?.trim() ?? "",
    scope: url.searchParams.get("scope")?.trim() ?? "",
    state: url.searchParams.get("state")?.trim() || null,
    codeChallenge: url.searchParams.get("code_challenge")?.trim() || null,
    codeChallengeMethod:
      url.searchParams.get("code_challenge_method")?.trim() || null,
    resource: url.searchParams.get("resource")?.trim() || null,
  };

  let decision: Awaited<ReturnType<typeof validateMcpAuthorizationRequest>>;
  try {
    decision = await validateMcpAuthorizationRequest(params);
  } catch (err) {
    return mcpOauthFailureResponse(err, requestId, "GET /api/mcp/authorize");
  }

  if (decision.kind === "error") {
    // Do not send the captain to login, and do not redirect to redirect_uri.
    // A missing or unregistered callback is a hard error. error_description
    // names the failure and does not list registered URIs.
    return NextResponse.json(
      { error: decision.error, error_description: decision.description },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }

  if (!userId) {
    const login = new URL("/login", mcpPublicOrigin());
    login.searchParams.set("callbackUrl", url.pathname + url.search);
    return NextResponse.redirect(login);
  }

  const consent = new URL(
    "/settings/connected-apps/authorize",
    mcpPublicOrigin(),
  );
  consent.searchParams.set("client_id", params.clientId);
  consent.searchParams.set("redirect_uri", params.redirectUri);
  consent.searchParams.set("scope", params.scope);
  if (params.state) consent.searchParams.set("state", params.state);
  if (params.codeChallenge) {
    consent.searchParams.set("code_challenge", params.codeChallenge);
  }
  if (params.codeChallengeMethod) {
    consent.searchParams.set(
      "code_challenge_method",
      params.codeChallengeMethod,
    );
  }
  if (params.resource) consent.searchParams.set("resource", params.resource);

  return NextResponse.redirect(consent);
}
