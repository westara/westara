import { resolveRequestId } from "@/lib/api/request-id-shared";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { beginStaffMfaSetup, getStaffEmail } from "@/lib/ops/staff-mfa";

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("ops:access", {
    mfaExempt: true,
    requestId,
  });
  if (userId instanceof Response) return userId;

  const email = await getStaffEmail(userId);
  if (!email) {
    return Response.json({ error: "User not found" }, { status: 404 });
  }

  try {
    const { otpauthUri } = await beginStaffMfaSetup({ userId, email });
    return Response.json({ otpauthUri });
  } catch {
    return Response.json(
      { error: "MFA encryption is not configured" },
      { status: 503 },
    );
  }
}
