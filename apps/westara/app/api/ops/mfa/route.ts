import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { getStaffMfaStatus } from "@/lib/ops/staff-mfa";

export async function GET() {
  const userId = await requireOpsApiAccess("ops:access", { mfaExempt: true });
  if (userId instanceof Response) return userId;

  const status = await getStaffMfaStatus(userId);
  return Response.json({ status });
}
