import { resolveRequestId } from "@/lib/api/request-id-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { opsMfaRateLimitResponse } from "@/lib/ops/staff-mfa-api-response";
import { consumeStaffRecoveryCode } from "@/lib/ops/staff-mfa-recovery";
import {
  assertWithinOpsMfaRateLimit,
  clearOpsMfaAttempts,
  OpsMfaRateLimitError,
  recordOpsMfaAttempt,
} from "@/lib/ops/staff-mfa-throttle";
import { opsMfaRecoveryCodeSchema } from "@/lib/validations/ops";

export async function POST(req: Request) {
  const requestId = resolveRequestId(req);
  const userId = await requireOpsApiAccess("ops:access", {
    mfaExempt: true,
    requestId,
  });
  if (userId instanceof Response) return userId;

  try {
    await assertWithinOpsMfaRateLimit("mfa_recovery", userId);
  } catch (error) {
    if (error instanceof OpsMfaRateLimitError) {
      return opsMfaRateLimitResponse(error);
    }
    throw error;
  }

  const body = await req.json().catch(() => null);
  const parsed = opsMfaRecoveryCodeSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid recovery code" }, { status: 400 });
  }

  const ok = await consumeStaffRecoveryCode({
    userId,
    code: parsed.data.code,
  });

  if (!ok) {
    await recordOpsMfaAttempt("mfa_recovery", userId);
    return Response.json({ error: "Invalid recovery code" }, { status: 401 });
  }

  await clearOpsMfaAttempts("mfa_recovery", userId);

  await recordOperatorAudit({
    actorUserId: userId,
    action: "ops.mfa_recovery_code_used",
    entityType: "user",
    entityId: userId,
    metadata: { requiresSetup: true },
  });

  return Response.json({ ok: true, requiresSetup: true });
}
