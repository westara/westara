import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { listMcpAuditForUser } from "@/lib/captain/mcp/mcp-audit";
import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import {
  listMcpGrantsForUser,
  revokeMcpGrant,
  setMcpGrantArt9,
} from "@/lib/captain/mcp/mcp-oauth-store";
import { parseMcpScopes } from "@/lib/captain/mcp/mcp-shared";

export const dynamic = "force-dynamic";

const revokeBodySchema = z.object({
  clientId: z.string().min(1).max(120),
});

const art9BodySchema = z.object({
  clientId: z.string().min(1).max(120),
  includeArt9: z.boolean(),
});

/**
 * MCP connections of the signed-in captain.
 *
 * GET lists each granted client with its scopes, when it was granted and
 * when it was last used, plus the recent call log.
 *
 * DELETE revokes a connection. Deleting the grant cascades to every token
 * under it, so the access token stops working immediately.
 *
 * PATCH turns Art. 9 consent on or off for one client. The OAuth grant stays.
 * Off restores the mask on the next read.
 */
export async function GET(request: Request): Promise<Response> {
  const requestId = resolveRequestId(request);
  if (!(await isMcpConnectorEnabled())) {
    return jsonApiError(
      { error: "Not found.", code: "NOT_FOUND", requestId },
      404,
    );
  }
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const [grants, audit] = await Promise.all([
    listMcpGrantsForUser(userId),
    listMcpAuditForUser(userId, 50),
  ]);

  // One pass: a revoked grant is not a connection.
  const connections = grants.flatMap((grant) =>
    grant.revokedAt
      ? []
      : [
          {
            clientId: grant.clientId,
            scopes: grant.scopes,
            includeArt9: grant.includeArt9,
            grantedAt: grant.grantedAt.toISOString(),
            lastUsedAt: grant.lastUsedAt?.toISOString() ?? null,
          },
        ],
  );

  return NextResponse.json({
    ok: true,
    connections,
    recentCalls: audit.map((row) => ({
      id: row.id,
      clientId: row.clientId,
      tool: row.tool,
      scopes: parseMcpScopes(row.scopes),
      result: row.result,
      rowCount: row.rowCount,
      createdAt: row.createdAt.toISOString(),
    })),
  });
}

export async function DELETE(request: Request): Promise<Response> {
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

  const parsed = revokeBodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonApiError(
      { error: "Invalid payload", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const revoked = await revokeMcpGrant(userId, parsed.data.clientId);
  return NextResponse.json({ ok: true, revoked });
}

export async function PATCH(request: Request): Promise<Response> {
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

  const parsed = art9BodySchema.safeParse(json);
  if (!parsed.success) {
    return jsonApiError(
      { error: "Invalid payload", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }

  const grant = await setMcpGrantArt9({
    userId,
    clientId: parsed.data.clientId,
    on: parsed.data.includeArt9,
  });
  if (!grant) {
    return jsonApiError(
      { error: "Not found.", code: "NOT_FOUND", requestId },
      404,
    );
  }
  return NextResponse.json({ ok: true, includeArt9: grant.includeArt9 });
}
