import {
  GtmServiceError,
  getGtmWorkspaceSnapshot,
  gtmErrorHttpStatus,
  gtmErrorMessage,
} from "@/lib/billing/gtm-service";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import {
  hasOpsPermission,
  type OpsPermission,
} from "@/lib/ops/staff-permissions-shared";
import { getStaffRolesForUser } from "@/lib/ops/staff-roles";

async function resolveGtmCapabilities(userId: string): Promise<{
  canManage: boolean;
  canPublish: boolean;
  canComped: boolean;
}> {
  const roles = await getStaffRolesForUser(userId);
  const has = (p: OpsPermission) => hasOpsPermission(roles, p);
  return {
    canManage: has("billing:manage_gtm"),
    canPublish: has("billing:publish_gtm"),
    canComped: has("billing:comped"),
  };
}

/** Full GTM workspace snapshot — catalog, offers, campaigns, env wiring. */
export async function GET() {
  const userId = await requireOpsApiAccess("billing:comped");
  if (userId instanceof Response) return userId;

  try {
    const capabilities = await resolveGtmCapabilities(userId);
    const workspace = await getGtmWorkspaceSnapshot(capabilities);

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.gtm_view",
      metadata: {
        offerCount: workspace.offers.length,
        campaignCount: workspace.campaigns.length,
      },
    });

    return Response.json({ workspace });
  } catch (err) {
    if (err instanceof GtmServiceError) {
      return Response.json(
        { error: gtmErrorMessage(err.message) },
        { status: gtmErrorHttpStatus(err.message) },
      );
    }
    console.error("[api/ops/billing/gtm]", err);
    return Response.json(
      { error: "Could not load go-to-market workspace" },
      { status: 500 },
    );
  }
}
