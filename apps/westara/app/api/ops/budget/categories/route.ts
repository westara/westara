import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import {
  getBudgetPlatformOverrides,
  getBudgetSubcategoryRollout,
  setBudgetPlatformOverrides,
  setBudgetSubcategoryRollout,
} from "@/lib/captain/budget/budget-platform-overrides";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";
import { budgetPlatformOverridesPatchSchema } from "@/lib/validations";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  const [overrides, subcategoryRollout] = await Promise.all([
    getBudgetPlatformOverrides(),
    getBudgetSubcategoryRollout(),
  ]);
  return NextResponse.json({ ok: true, overrides, subcategoryRollout });
}

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  let body: z.infer<typeof budgetPlatformOverridesPatchSchema>;
  try {
    body = budgetPlatformOverridesPatchSchema.parse(await request.json());
  } catch (err) {
    if (err instanceof z.ZodError) {
      return NextResponse.json(
        { error: err.issues[0]?.message ?? "Invalid overrides payload." },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    const overrides = body.overrides
      ? await setBudgetPlatformOverrides(body.overrides, userId)
      : await getBudgetPlatformOverrides();
    const subcategoryRollout = body.subcategoryRollout
      ? await setBudgetSubcategoryRollout(body.subcategoryRollout, userId)
      : await getBudgetSubcategoryRollout();

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.budget_taxonomy_update",
      metadata: {
        ...(body.overrides ? { overrideCount: overrides.length } : {}),
        ...(body.subcategoryRollout ? { subcategoryRollout } : {}),
      },
    });

    if (body.overrides) revalidatePath("/(captain)", "layout");
    return NextResponse.json({ ok: true, overrides, subcategoryRollout });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.budget.categories",
      requestId,
      fallbackMessage: "Could not save platform category overrides.",
    });
  }
}
