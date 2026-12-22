import { resolveRequestId } from "@/lib/api/request-id-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import {
  completeStaffMfaSetup,
  getStaffMfaStatus,
  verifyStaffMfaSession,
} from "@/lib/ops/staff-mfa";
import { opsMfaRateLimitResponse } from "@/lib/ops/staff-mfa-api-response";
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
    await assertWithinOpsMfaRateLimit("mfa_verify", userId);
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

  const status = await getStaffMfaStatus(userId);

  if (status === "enabled") {
    const ok = await verifyStaffMfaSession({
      userId,
      code: parsed.data.code,
    });
    if (!ok) {
      await recordOpsMfaAttempt("mfa_verify", userId);
      return Response.json({ error: "Invalid code" }, { status: 401 });
    }
    await clearOpsMfaAttempts("mfa_verify", userId);
    const mfaGrant = await mintStaffMfaSessionGrant(userId);
    return Response.json({ ok: true, setup: false, mfaGrant });
  }

  const result = await completeStaffMfaSetup({
    userId,
    code: parsed.data.code,
  });

  if (!result.ok) {
    await recordOpsMfaAttempt("mfa_verify", userId);
    return Response.json({ error: "Invalid code" }, { status: 401 });
  }

  await clearOpsMfaAttempts("mfa_verify", userId);

  await recordOperatorAudit({
    actorUserId: userId,
    action: "ops.mfa_setup_completed",
    entityType: "user",
    entityId: userId,
  });
  await recordOperatorAudit({
    actorUserId: userId,
    action: "ops.mfa_enabled",
    entityType: "user",
    entityId: userId,
  });
  await recordOperatorAudit({
    actorUserId: userId,
    action: "ops.mfa_recovery_codes_generated",
    entityType: "user",
    entityId: userId,
    metadata: { codeCount: result.recoveryCodes.length },
  });

  const mfaGrant = await mintStaffMfaSessionGrant(userId);
  return Response.json({
    ok: true,
    setup: true,
    recoveryCodes: result.recoveryCodes,
    mfaGrant,
  });
}
