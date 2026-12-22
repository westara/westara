import { resolveRequestId } from "@/lib/api/request-id-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { verifyStaffMfaSession } from "@/lib/ops/staff-mfa";
import { opsMfaRateLimitResponse } from "@/lib/ops/staff-mfa-api-response";
import { createRecoveryCodesForUser } from "@/lib/ops/staff-mfa-recovery";
import { mintStaffMfaSessionGrant } from "@/lib/ops/staff-mfa-session-grant-server";
import {
  assertWithinOpsMfaRateLimit,
  clearOpsMfaAttempts,
  OpsMfaRateLimitError,
  recordOpsMfaAttempt,
} from "@/lib/ops/staff-mfa-throttle";
import { opsMfaCodeSchema } from "@/lib/validations/ops";

export async function POST(req: Request) {
  const requestId = resolveRequestId(req);
  const userId = await requireOpsApiAccess("ops:access", {
    mfaExempt: true,
    requestId,
  });
  if (userId instanceof Response) return userId;

  try {
    await assertWithinOpsMfaRateLimit("mfa_manage", userId);
  } catch (error) {
    if (error instanceof OpsMfaRateLimitError) {
      return opsMfaRateLimitResponse(error);
    }
    throw error;
  }

  const body = await req.json().catch(() => null);
  const parsed = opsMfaCodeSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid code" }, { status: 400 });
  }

  const ok = await verifyStaffMfaSession({
    userId,
    code: parsed.data.code,
  });

  if (!ok) {
    await recordOpsMfaAttempt("mfa_manage", userId);
    return Response.json(
      { error: "Invalid authenticator code" },
      { status: 401 },
    );
  }

  await clearOpsMfaAttempts("mfa_manage", userId);

  const [recoveryCodes, mfaGrant] = await Promise.all([
    createRecoveryCodesForUser(userId),
    mintStaffMfaSessionGrant(userId),
  ]);

  await recordOperatorAudit({
    actorUserId: userId,
    action: "ops.mfa_recovery_codes_generated",
    entityType: "user",
    entityId: userId,
    metadata: { codeCount: recoveryCodes.length, regenerated: true },
  });

  return Response.json({ ok: true, recoveryCodes, mfaGrant });
}
