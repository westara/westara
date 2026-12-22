import { z } from "zod";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import {
  getPlatformOnboardingSettings,
  setPlatformOnboardingSettings,
} from "@/lib/ops/platform-onboarding-settings";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  starterShells: z.enum(["off", "minimal", "role_pack"]),
  matchFocus: z.boolean(),
});

/** Marketing Ops — starter account shells seeded at onboarding complete. */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const access = await requireOpsApiAccess("billing:comped", { requestId });
  if (access instanceof Response) return access;

  const settings = await getPlatformOnboardingSettings();
  return jsonOk({ settings }, requestId);
}

export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const access = await requireOpsApiAccess("billing:comped", { requestId });
  if (access instanceof Response) return access;
  const userId = access;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON", 400, {
      code: "INVALID_JSON",
      requestId,
    });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid starter account policy", 400, {
      code: "VALIDATION",
      requestId,
    });
  }

  const settings = await setPlatformOnboardingSettings(parsed.data, userId);

  await recordOperatorAudit({
    actorUserId: userId,
    action: "ops.onboarding_settings_update",
    entityType: "platform",
    entityId: "onboarding_settings",
    metadata: {
      starterShells: settings.starterShells,
      matchFocus: settings.matchFocus,
    },
  }).catch(() => {
    /* non-fatal */
  });

  return jsonOk({ settings }, requestId);
}
