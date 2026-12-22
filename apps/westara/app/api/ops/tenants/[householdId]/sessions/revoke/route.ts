import { resolveRequestId } from "@/lib/api/request-id-shared";
import { isAuthUserUuid } from "@/lib/auth/auth-signin-side-effects-shared";
import { logger } from "@/lib/logger";
import { revokeAllHouseholdUserSessions } from "@/lib/ops/ops-session-security";
import { parseOpsSessionReason } from "@/lib/ops/ops-session-security-shared";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { opsSessionRevokeSchema } from "@/lib/validations/ops";

export const dynamic = "force-dynamic";

/** Force sign-out on every device. Reason, confirm, then audit. */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ householdId: string }> },
) {
  const requestId = resolveRequestId(req);
  const actorUserId = await requireOpsApiAccess("tenant:view", { requestId });
  if (actorUserId instanceof Response) return actorUserId;

  const { householdId } = await ctx.params;
  if (!isAuthUserUuid(householdId)) {
    return Response.json({ error: "Invalid household id" }, { status: 400 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = opsSessionRevokeSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ error: "Invalid input" }, { status: 400 });
  }
  const reason = parseOpsSessionReason(parsed.data.reason);
  if (!reason.ok) {
    return Response.json({ error: reason.error }, { status: 400 });
  }

  try {
    const result = await revokeAllHouseholdUserSessions({
      householdId,
      userId: parsed.data.userId,
      audit: { actorUserId, reason: reason.reason },
    });
    if (!result) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    return Response.json({
      ok: true,
      revokedCount: result.revokedCount,
      tokenVersion: result.revokedTokenVersion,
    });
  } catch (err) {
    logger.error("ops.tenant_sessions.revoke_failed", {
      error: err instanceof Error ? err.message : "unknown",
    });
    return Response.json(
      { error: "Could not end the sessions" },
      { status: 500 },
    );
  }
}
