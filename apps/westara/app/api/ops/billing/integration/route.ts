import { buildOpsBillingIntegrationReport } from "@/lib/ops/billing-integration";
import { requireOpsApiContext } from "@/lib/ops/saas-ops-guard";
import { hasSuperAdminRole } from "@/lib/ops/staff-roles-shared";

/** Read-only Stripe / BTCPay wiring status — no secrets. Payment infra. */
export async function GET() {
  const access = await requireOpsApiContext("platform:health");
  if (access instanceof Response) return access;

  try {
    const report = await buildOpsBillingIntegrationReport({
      canSwitchStripeMode: hasSuperAdminRole(access.roles),
    });
    return Response.json({ report });
  } catch (err) {
    console.error("[api/ops/billing/integration]", err);
    return Response.json(
      { error: "Could not load billing integration status" },
      { status: 500 },
    );
  }
}
