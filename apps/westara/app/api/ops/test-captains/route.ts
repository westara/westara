import { resolveRequestId } from "@/lib/api/request-id-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import {
  provisionTestCaptain,
  TestCaptainProvisionError,
} from "@/lib/ops/test-captain-provision";
import { mapTestCaptainProvisionError } from "@/lib/ops/test-captain-provision-shared";
import { opsTestCaptainProvisionSchema } from "@/lib/validations/ops";

function mapProvisionError(error: TestCaptainProvisionError): Response {
  const status =
    error.code === "WEAK_PASSWORD" ||
    error.code === "BREACHED_PASSWORD" ||
    error.code === "INVALID_INPUT"
      ? 400
      : error.code === "HOUSEHOLD_NOT_FOUND"
        ? 404
        : error.code === "SOVEREIGN_HOUSEHOLD"
          ? 400
          : 500;

  return Response.json(
    {
      error: mapTestCaptainProvisionError(error.code),
      code: error.code,
    },
    { status },
  );
}

/** Provision a beta test captain — account, household, complimentary plan. */
export async function POST(req: Request) {
  const requestId = resolveRequestId(req);
  const actorUserId = await requireOpsApiAccess("billing:comped", {
    requestId,
  });
  if (actorUserId instanceof Response) return actorUserId;

  const body = await req.json().catch(() => null);
  const parsed = opsTestCaptainProvisionSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const until = parsed.data.until
    ? new Date(`${parsed.data.until}T23:59:59.999Z`)
    : null;
  if (until && Number.isNaN(until.getTime())) {
    return Response.json({ error: "Invalid until date" }, { status: 400 });
  }

  try {
    const result = await provisionTestCaptain({
      email: parsed.data.email,
      password: parsed.data.password,
      plan: parsed.data.plan,
      displayName: parsed.data.displayName,
      householdName: parsed.data.householdName,
      until,
      note: parsed.data.note ?? null,
      skipOnboarding: parsed.data.skipOnboarding,
    });

    await recordOperatorAudit({
      actorUserId,
      action: "ops.comped_test_captain_provisioned",
      entityType: "user",
      entityId: result.userId,
      metadata: {
        email: result.email,
        householdId: result.householdId,
        plan: result.planId,
        created: result.created,
        skipOnboarding: result.skipOnboarding,
        until: parsed.data.until ?? null,
        note: parsed.data.note ?? null,
      },
    });

    return Response.json({ ok: true, result });
  } catch (error) {
    if (error instanceof TestCaptainProvisionError) {
      return mapProvisionError(error);
    }
    console.error("[api/ops/test-captains]", error);
    return Response.json(
      { error: "Could not provision test tenant" },
      { status: 500 },
    );
  }
}
