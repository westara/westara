import "server-only";

import { NextResponse } from "next/server";

import { jsonApiError } from "@/lib/api/map-api-error";
import { mcpOauthDbFailure } from "@/lib/captain/mcp/mcp-oauth-http-shared";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

function reportMcpOauthDbFailure(
  err: unknown,
  requestId: string,
  route: string,
): ReturnType<typeof mcpOauthDbFailure> {
  const failure = mcpOauthDbFailure(err);
  if (failure.status === 503) {
    logger.warn("mcp.oauth.temporarily_unavailable", {
      route,
      requestId,
      code: failure.sqlstate,
    });
    return failure;
  }
  logger.error("mcp.oauth.server_error", {
    route,
    requestId,
    code: failure.sqlstate,
  });
  reportException(err, { requestId, route });
  return failure;
}

/**
 * OAuth JSON for a database failure on `/api/mcp/authorize` or `/api/mcp/token`.
 * The body is `error` / `error_description`. The query text stays in the log.
 */
export function mcpOauthFailureResponse(
  err: unknown,
  requestId: string,
  route: string,
): NextResponse {
  const failure = reportMcpOauthDbFailure(err, requestId, route);
  return NextResponse.json(
    {
      error: failure.error,
      error_description: failure.description,
      requestId,
    },
    {
      status: failure.status,
      headers: { "cache-control": "no-store", pragma: "no-cache" },
    },
  );
}

/**
 * Consent POST failure. The captain UI reads `{ error, code, requestId }`,
 * so this keeps that envelope and uses the same status split.
 */
export function mcpGrantDbFailureResponse(
  err: unknown,
  requestId: string,
): NextResponse {
  const failure = reportMcpOauthDbFailure(
    err,
    requestId,
    "POST /api/mcp/authorize/grant",
  );
  return jsonApiError(
    {
      error: failure.description,
      code: failure.status === 503 ? "TEMPORARILY_UNAVAILABLE" : "SERVER_ERROR",
      requestId,
    },
    failure.status,
  );
}
