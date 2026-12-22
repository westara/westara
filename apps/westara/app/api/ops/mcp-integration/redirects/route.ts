import { z } from "zod";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { replaceMcpClientRedirectUris } from "@/lib/captain/mcp/mcp-oauth-store";
import {
  isMcpOauthClientId,
  MCP_REDIRECT_URI_LIMIT,
  normalizeMcpRedirectUris,
} from "@/lib/captain/mcp/mcp-redirect-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

const bodySchema = z.object({
  clientId: z.string().min(1).max(64),
  redirectUris: z.array(z.string().max(500)).max(MCP_REDIRECT_URI_LIMIT),
});

/**
 * Replace redirect URIs for one pre-registered MCP client.
 *
 * An empty array denies every redirect. Only grok, grok-bot, and cursor
 * can be updated. Production refuses the write: that allowlist changes
 * only through a migration. Local and QA (any other VERCEL_ENV) still write.
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  if (process.env.VERCEL_ENV === "production") {
    return Response.json(
      {
        error:
          "Redirect allowlist changes in production go through a migration.",
        requestId,
      },
      { status: 403 },
    );
  }
  const userId = await requireOpsApiAccess("platform:health");
  if (userId instanceof Response) return userId;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON", requestId }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success || !isMcpOauthClientId(parsed.data.clientId)) {
    return Response.json(
      { error: "Invalid payload", requestId },
      { status: 400 },
    );
  }

  const normalized = normalizeMcpRedirectUris(parsed.data.redirectUris);
  if (!normalized.ok) {
    return Response.json(
      { error: normalized.error, requestId },
      { status: 400 },
    );
  }

  const updated = await replaceMcpClientRedirectUris(
    parsed.data.clientId,
    normalized.uris,
  );
  if (!updated) {
    return Response.json(
      { error: "Unknown client.", requestId },
      { status: 404 },
    );
  }

  await recordOperatorAudit({
    actorUserId: userId,
    action: "ops.mcp_redirect_uris",
    metadata: {
      clientId: updated.clientId,
      redirectCount: updated.redirectUris.length,
    },
  });

  return Response.json({
    ok: true,
    clientId: updated.clientId,
    redirectUris: updated.redirectUris,
    requestId,
  });
}
