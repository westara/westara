import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError } from "@/lib/api/map-api-error";
import { mcpGrantDbFailureResponse } from "@/lib/api/mcp-oauth-failure";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import {
  grantMcpAuthorization,
  validateMcpAuthorizationRequest,
} from "@/lib/captain/mcp/mcp-oauth-server";
import {
  intersectGrantedMcpScopes,
  mcpAudienceMatches,
  mcpPublicOrigin,
  mcpResourceUri,
} from "@/lib/captain/mcp/mcp-shared";

export const dynamic = "force-dynamic";

const grantBodySchema = z.object({
  // CIMD client ids are https URLs (mcp-cimd-shared.ts).
  clientId: z.string().min(1).max(2048),
  redirectUri: z.string().min(1).max(500),
  scope: z.string().max(500),
  /** What the client asked for. Granted scopes are the intersection. */
  requestedScope: z.string().max(500).optional(),
  codeChallenge: z.string().min(1).max(500),
  codeChallengeMethod: z.string().max(20).optional(),
  state: z.string().max(500).nullish(),
  resource: z.string().max(500).nullish(),
  includeArt9: z.boolean().optional(),
});

/**
 * Grant the scopes the captain ticked and mint the authorization code.
 *
 * The request is re-validated here: the consent screen may have been open
 * for a while, and the redirect URI and PKCE challenge must still match what
 * the client asked for.
 */
export async function POST(request: Request): Promise<Response> {
  const requestId = resolveRequestId(request);
  if (!(await isMcpConnectorEnabled())) {
    return jsonApiError(
      { error: "Not found.", code: "NOT_FOUND", requestId },
      404,
    );
  }
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid JSON", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const parsed = grantBodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonApiError(
      { error: "Invalid payload", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const body = parsed.data;
  if (!mcpAudienceMatches(body.resource)) {
    return jsonApiError(
      {
        error: "resource does not match this server.",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  try {
    const decision = await validateMcpAuthorizationRequest({
      clientId: body.clientId,
      redirectUri: body.redirectUri,
      responseType: "code",
      scope: body.requestedScope ?? body.scope,
      state: body.state ?? null,
      codeChallenge: body.codeChallenge,
      codeChallengeMethod: body.codeChallengeMethod ?? null,
      resource: body.resource ?? null,
    });

    if (decision.kind === "error") {
      return jsonApiError(
        { error: decision.description, code: "VALIDATION_ERROR", requestId },
        400,
      );
    }

    // Only scopes the captain ticked, and only if the client asked for them.
    const grantedScopes = intersectGrantedMcpScopes(
      body.requestedScope ?? body.scope,
      body.scope,
    ).filter((scope) => decision.scopes.includes(scope));
    if (grantedScopes.length === 0) {
      return jsonApiError(
        {
          error: "No permission was confirmed.",
          code: "VALIDATION_ERROR",
          requestId,
        },
        400,
      );
    }

    const resource = body.resource?.trim() || mcpResourceUri();

    const { code } = await grantMcpAuthorization({
      userId,
      clientId: body.clientId,
      scopes: grantedScopes,
      // Art. 9 consent is a separate checkbox. This screen does not show it,
      // so it sends false and a re-grant does not withdraw an existing consent.
      // True is stored only when the caller sets the flag.
      includeArt9: body.includeArt9 === true,
      redirectUri: body.redirectUri.trim(),
      codeChallenge: body.codeChallenge,
      codeChallengeMethod: body.codeChallengeMethod ?? "S256",
      resource,
    });

    return NextResponse.json({ ok: true, code, iss: mcpPublicOrigin() });
  } catch (err) {
    return mcpGrantDbFailureResponse(err, requestId);
  }
}
