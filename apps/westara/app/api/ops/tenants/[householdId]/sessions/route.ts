import { resolveRequestId } from "@/lib/api/request-id-shared";
import { isAuthUserUuid } from "@/lib/auth/auth-signin-side-effects-shared";
import { logger } from "@/lib/logger";
import { getHouseholdSessionCounts } from "@/lib/ops/ops-session-security";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

export const dynamic = "force-dynamic";

/** Active session counts and last sign-in. No device or place. */
export async function GET(
  req: Request,
  ctx: { params: Promise<{ householdId: string }> },
) {
  const requestId = resolveRequestId(req);
  const userId = await requireOpsApiAccess("tenant:view", { requestId });
  if (userId instanceof Response) return userId;

  const { householdId } = await ctx.params;
  if (!isAuthUserUuid(householdId)) {
    return Response.json({ error: "Invalid household id" }, { status: 400 });
  }

  try {
    const members = await getHouseholdSessionCounts(householdId);
    if (!members) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }
    return Response.json({ members });
  } catch (err) {
    logger.error("ops.tenant_sessions.counts_failed", {
      error: err instanceof Error ? err.message : "unknown",
    });
    return Response.json(
      { error: "Could not load session counts" },
      { status: 500 },
    );
  }
}
