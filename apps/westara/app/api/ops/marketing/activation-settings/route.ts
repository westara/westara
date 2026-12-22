import { z } from "zod";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import {
  GETTING_STARTED_CHROME_DAYS_MAX,
  GETTING_STARTED_CHROME_DAYS_MIN,
} from "@/lib/captain/bridge/setup-chrome-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import {
  getPlatformActivationSettings,
  setGettingStartedChromeDays,
} from "@/lib/ops/platform-activation-settings";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  gettingStartedChromeDays: z
    .number()
    .int()
    .min(GETTING_STARTED_CHROME_DAYS_MIN)
    .max(GETTING_STARTED_CHROME_DAYS_MAX),
});

/** Marketing Ops — Getting started chrome window (days after first product entry). */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const access = await requireOpsApiAccess("billing:comped", { requestId });
  if (access instanceof Response) return access;

  const settings = await getPlatformActivationSettings();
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
    return jsonError("Invalid gettingStartedChromeDays", 400, {
      code: "VALIDATION",
      requestId,
    });
  }

  const settings = await setGettingStartedChromeDays(
    parsed.data.gettingStartedChromeDays,
    userId,
  );

  await recordOperatorAudit({
    actorUserId: userId,
    action: "ops.onboarding_settings_update",
    entityType: "platform",
    entityId: "activation_settings",
    metadata: {
      gettingStartedChromeDays: settings.gettingStartedChromeDays,
    },
  }).catch(() => {
    /* non-fatal */
  });

  return jsonOk({ settings }, requestId);
}
