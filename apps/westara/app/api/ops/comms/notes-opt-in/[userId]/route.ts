import { resolveRequestId } from "@/lib/api/request-id-shared";
import { isAuthUserUuid } from "@/lib/auth/auth-signin-side-effects-shared";
import { logger } from "@/lib/logger";
import { getNotesOptInDetail } from "@/lib/ops/notes-opt-in-overview";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

export const dynamic = "force-dynamic";

/** One opt-in proof: email, stored sentence, allowlisted audit. */
export async function GET(
  req: Request,
  ctx: { params: Promise<{ userId: string }> },
) {
  const requestId = resolveRequestId(req);
  const actorUserId = await requireOpsApiAccess("billing:comped", {
    requestId,
  });
  if (actorUserId instanceof Response) return actorUserId;

  const { userId } = await ctx.params;
  if (!isAuthUserUuid(userId)) {
    return Response.json({ error: "Invalid id" }, { status: 400 });
  }

  try {
    const entry = await getNotesOptInDetail(userId);
    if (!entry) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }

    await recordOperatorAudit({
      actorUserId,
      action: "ops.notes_opt_in_view",
      entityType: "user",
      entityId: userId,
      metadata: {
        consentVersion: entry.consentVersion,
        status: entry.status,
      },
    });

    return Response.json({ entry });
  } catch (err) {
    logger.error("ops.notes_opt_in.detail_failed", {
      error: err instanceof Error ? err.message : "unknown",
    });
    return Response.json(
      { error: "Could not load notes opt-in" },
      { status: 500 },
    );
  }
}
