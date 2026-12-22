import {
  isPolicyVersionDate,
  legalOperatorToFormInput,
  marketingLegalHrefs,
  parseStoredLegalOperator,
} from "@captain/marketing-shared";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { purgeLegalOperatorCaches } from "@/lib/ops/legal-operator-purge";
import {
  getResolvedLegalOperator,
  setLegalOperator,
} from "@/lib/ops/legal-operator-store";
import { resolveLegalMarketingOrigin } from "@/lib/ops/legal-posture";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import {
  requireOpsApiAccess,
  requireSuperAdminApiAccess,
} from "@/lib/ops/saas-ops-guard";
import { getStaffRolesForUser } from "@/lib/ops/staff-roles";
import { hasSuperAdminRole } from "@/lib/ops/staff-roles-shared";

const patchSchema = z.object({
  serviceName: z.string().trim().min(1).max(80),
  operatorName: z.string().trim().min(2).max(160),
  legalForm: z.string().trim().min(1).max(40),
  partners: z.string().trim().min(1).max(400),
  address: z.string().trim().min(3).max(400),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(40).optional().default(""),
  vatId: z.string().trim().max(40).optional().default(""),
  jurisdiction: z.string().trim().min(1).max(200),
  policyVersion: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
    .refine(isPolicyVersionDate, "Use a real date (YYYY-MM-DD)"),
});

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  try {
    const resolved = await getResolvedLegalOperator({ fresh: true });
    const roles = await getStaffRolesForUser(userId);
    return Response.json(
      {
        operator: resolved.operator,
        form: legalOperatorToFormInput(resolved.operator),
        source: resolved.source,
        updatedAt: resolved.updatedAt,
        hrefs: marketingLegalHrefs(resolveLegalMarketingOrigin()),
        canWrite: hasSuperAdminRole(roles),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return mapApiError(err, {
      route: "ops.legal_operator",
      requestId,
      fallbackMessage: "Could not load legal operator",
    });
  }
}

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireSuperAdminApiAccess({ requestId });
  if (userId instanceof Response) return userId;

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await request.json());
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: err.issues[0]?.message ?? "Invalid legal operator" },
        { status: 400 },
      );
    }
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = parseStoredLegalOperator(body);
  if (!parsed) {
    return Response.json(
      { error: "Legal name and address are required" },
      { status: 400 },
    );
  }

  try {
    const resolved = await setLegalOperator(parsed, userId);
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.legal_operator_update",
      entityType: "platform",
      entityId: "legal_operator",
      metadata: {
        operatorName: parsed.operatorName,
        policyVersion: parsed.policyVersion,
      },
    });
    revalidatePath("/ops/legal");
    // Best-effort: never throws, a failed purge must not fail the save.
    await purgeLegalOperatorCaches();
    return Response.json({
      ok: true,
      operator: resolved.operator,
      form: legalOperatorToFormInput(resolved.operator),
      source: resolved.source,
      updatedAt: resolved.updatedAt,
      canWrite: true,
    });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.legal_operator",
      requestId,
      fallbackMessage: "Could not save legal operator",
    });
  }
}
