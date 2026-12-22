import { resolveRequestId } from "@/lib/api/request-id-shared";
import { isAuthUserUuid } from "@/lib/auth/auth-signin-side-effects-shared";
import { logger } from "@/lib/logger";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { revealHouseholdUserSessions } from "@/lib/ops/ops-session-security";
import { parseOpsSessionReason } from "@/lib/ops/ops-session-security-shared";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { opsSessionRevealSchema } from "@/lib/validations/ops";

export const dynamic = "force-dynamic";

/** Security case: device and place after a typed reason and an audit row. */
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

  const parsed = opsSessionRevealSchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ error: "Invalid input" }, { status: 400 });
  }
  const reason = parseOpsSessionReason(parsed.data.reason);
  if (!reason.ok) {
    return Response.json({ error: reason.error }, { status: 400 });
  }

  try {
    const sessions = await revealHouseholdUserSessions({
      householdId,
      userId: parsed.data.userId,
    });
    if (!sessions) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    await recordOperatorAudit({
      actorUserId,
      action: "ops.tenant_sessions_revealed",
      entityType: "user",
      entityId: parsed.data.userId,
      metadata: {
        householdId,
        reason: reason.reason,
        sessionCount: sessions.length,
      },
    });

    return Response.json({ sessions });
  } catch (err) {
    logger.error("ops.tenant_sessions.reveal_failed", {
      error: err instanceof Error ? err.message : "unknown",
    });
    return Response.json(
      { error: "Could not open the security case" },
      { status: 500 },
    );
  }
}
