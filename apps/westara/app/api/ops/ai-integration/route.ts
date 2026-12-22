import { revalidatePath } from "next/cache";
import { z } from "zod";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { buildOpsAiIntegrationReport } from "@/lib/ops/ai-integration";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { setPlatformAiRouting } from "@/lib/ops/platform-ai-routing";
import {
  isValidXaiModelIdFormat,
  normalizePlatformAiRouting,
  PLATFORM_AI_MODEL_SLOTS,
  type PlatformAiRouting,
} from "@/lib/ops/platform-ai-routing-shared";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

const slotModelSchema = z
  .string()
  .trim()
  .max(128)
  .nullable()
  .refine(
    (v) => v == null || v === "" || isValidXaiModelIdFormat(v),
    "Invalid model id format",
  );

const patchSchema = z.object({
  routing: z.object({
    models: z.record(z.string(), slotModelSchema).optional().default({}),
    aliases: z
      .record(z.string().trim().max(128), z.string().trim().max(128))
      .optional()
      .default({}),
    catalogExtras: z
      .array(
        z.object({
          id: z.string().trim().max(128),
          label: z.string().trim().max(80),
          description: z.string().trim().max(200).optional(),
        }),
      )
      .max(40)
      .optional()
      .default([]),
    notes: z.string().trim().max(2000).nullable().optional(),
  }),
});

/** Read-only xAI/Grok deployment wiring — platform staff only. */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:ai_usage", { requestId });
  if (userId instanceof Response) return userId;

  try {
    const report = await buildOpsAiIntegrationReport();
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.ai_integration_view",
      metadata: { deploymentMode: report.deploymentMode },
    });
    return Response.json({ report });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.ai-integration",
      requestId,
      fallbackMessage: "Could not load AI integration status",
    });
  }
}

/** Persist platform model routing (no secrets) — applies within ~15s cache. */
export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:ai_usage", { requestId });
  if (userId instanceof Response) return userId;

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await request.json());
  } catch (err) {
    if (err instanceof z.ZodError) {
      return Response.json(
        { error: err.issues[0]?.message ?? "Invalid model routing payload" },
        { status: 400 },
      );
    }
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  try {
    // Drop unknown slots; keep only known PLATFORM_AI_MODEL_SLOTS
    const models: PlatformAiRouting["models"] = {};
    for (const slot of PLATFORM_AI_MODEL_SLOTS) {
      const raw = body.routing.models[slot];
      if (raw == null || raw === "") {
        models[slot] = null;
      } else if (isValidXaiModelIdFormat(raw)) {
        models[slot] = raw.trim();
      }
    }

    const aliases: Record<string, string> = {};
    for (const [k, v] of Object.entries(body.routing.aliases)) {
      if (isValidXaiModelIdFormat(k) && isValidXaiModelIdFormat(v)) {
        aliases[k.trim()] = v.trim();
      }
    }

    const routing = normalizePlatformAiRouting({
      models,
      aliases,
      catalogExtras: body.routing.catalogExtras,
      notes: body.routing.notes ?? null,
    });

    await setPlatformAiRouting(routing, userId);

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.ai_integration_update",
      metadata: {
        slotsSet: PLATFORM_AI_MODEL_SLOTS.filter(
          (s) => typeof routing.models[s] === "string" && routing.models[s],
        ),
        aliasCount: Object.keys(routing.aliases).length,
        catalogExtraCount: routing.catalogExtras.length,
      },
    });

    revalidatePath("/ops/ai");
    const report = await buildOpsAiIntegrationReport();
    return Response.json({ ok: true, report });
  } catch (err) {
    return mapApiError(err, {
      route: "ops.ai-integration",
      requestId,
      fallbackMessage: "Could not save platform model routing",
    });
  }
}
