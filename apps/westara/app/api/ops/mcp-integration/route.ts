import { z } from "zod";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { buildOpsMcpReport } from "@/lib/ops/mcp-integration";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

/** Read-only MCP connector status — counts and states, no captain budget data. */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  try {
    const report = await buildOpsMcpReport();
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.mcp_integration_view",
      metadata: {
        connectorEnabled: report.connectorEnabled,
        activeGrants: report.totals.activeGrants,
      },
    });
    return Response.json({ report, requestId });
  } catch (err) {
    console.error("[api/ops/mcp-integration]", err);
    return Response.json(
      { error: "Could not load MCP connector status", requestId },
      { status: 500 },
    );
  }
}

const revokeBodySchema = z.object({
  /** Revoke every grant of one client. */
  clientId: z.string().min(1).max(120).optional(),
  /** Revoke every grant of one captain. */
  userId: z.uuid().optional(),
  /** Revoke every grant, whatever the client. */
  all: z.boolean().optional(),
});

/**
 * Kill switch — revoke MCP grants.
 *
 * Deleting a grant cascades to its tokens, so the access token stops
 * working immediately. This is the operator escape hatch when an AI client
 * mishandles the data.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON", requestId }, { status: 400 });
  }

  const parsed = revokeBodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid payload", requestId },
      { status: 400 },
    );
  }

  const body = parsed.data;
  const {
    revokeAllMcpGrants,
    revokeAllMcpGrantsForClient,
    revokeMcpGrantsForUser,
  } = await import("@/lib/ops/mcp-integration");

  let revoked = 0;
  let scope = "none";
  if (body.all === true) {
    revoked = await revokeAllMcpGrants();
    scope = "all";
  } else if (body.clientId) {
    revoked = await revokeAllMcpGrantsForClient(body.clientId);
    scope = "client";
  } else if (body.userId) {
    revoked = await revokeMcpGrantsForUser(body.userId);
    scope = "user";
  } else {
    return Response.json(
      { error: "Provide clientId, userId, or all", requestId },
      { status: 400 },
    );
  }

  await recordOperatorAudit({
    actorUserId: userId,
    action: "ops.mcp_revoke",
    metadata: { scope, revoked, clientId: body.clientId ?? null },
  });

  return Response.json({ ok: true, revoked, requestId });
}
