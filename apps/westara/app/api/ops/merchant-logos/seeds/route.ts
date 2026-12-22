import { z } from "zod";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";
import {
  checkMerchantLogoSeeds,
  loadMerchantLogoSeedStatus,
  pinMerchantLogoSeed,
  rejectMerchantLogoSeed,
} from "@/lib/ops/merchant-logo-seed";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

export const dynamic = "force-dynamic";

const localeSchema = z.enum(CAPTAIN_LOCALES);

const postSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("check"),
    locale: localeSchema,
    again: z.boolean().optional(),
    rows: z
      .array(
        z.strictObject({
          seedId: z.string().trim().min(3).max(80),
          domain: z.string().trim().min(1).max(200),
        }),
      )
      .max(80)
      .optional(),
  }),
  z.strictObject({
    action: z.literal("pin"),
    seedId: z.string().trim().min(3).max(80),
    domain: z.string().trim().min(1).max(200),
  }),
  z.strictObject({
    action: z.literal("reject"),
    seedId: z.string().trim().min(3).max(80),
  }),
]);

/** Queue verdict and cached Logo.dev status for one language. Does not pin. */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  const locale = localeSchema.safeParse(
    new URL(request.url).searchParams.get("locale") ?? "",
  );
  if (!locale.success) {
    return jsonError("Unknown language.", 400, { requestId });
  }

  try {
    const status = await loadMerchantLogoSeedStatus(locale.data);
    return jsonOk({ locale: locale.data, ...status }, requestId);
  } catch (err) {
    console.error("[api/ops/merchant-logos/seeds]", err);
    return jsonError("Could not load suggested seeds.", 500, { requestId });
  }
}

/** Check Logo.dev, pin a suggestion, or reject its host name. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  let body: z.infer<typeof postSchema>;
  try {
    body = postSchema.parse(await request.json());
  } catch (err) {
    const message =
      err instanceof z.ZodError
        ? (err.issues[0]?.message ?? "Invalid suggestion.")
        : "Invalid JSON";
    return jsonError(message, 400, { requestId });
  }

  try {
    if (body.action === "check") {
      const result = await checkMerchantLogoSeeds(body);
      return jsonOk({ locale: body.locale, ...result }, requestId);
    }

    if (body.action === "pin") {
      const result = await pinMerchantLogoSeed(body);
      if (!result.ok) {
        return jsonError(result.error, result.status, { requestId });
      }
      await recordOperatorAudit({
        actorUserId: userId,
        action: "ops.merchant_logos_update",
        metadata: {
          seedId: body.seedId,
          domain: result.domain,
          label: result.label,
          category: result.category,
          verdict: "pinned",
        },
      });
      return jsonOk(
        {
          ok: true,
          label: result.label,
          domain: result.domain,
          category: result.category,
          warnings: result.warnings,
        },
        requestId,
      );
    }

    const result = await rejectMerchantLogoSeed(body.seedId);
    if (!result.ok) {
      return jsonError(result.error, result.status, { requestId });
    }
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.merchant_logos_update",
      metadata: {
        seedId: body.seedId,
        label: result.label,
        verdict: "rejected",
      },
    });
    return jsonOk({ ok: true, label: result.label }, requestId);
  } catch (err) {
    console.error("[api/ops/merchant-logos/seeds]", err);
    return jsonError("Could not save that suggestion.", 500, { requestId });
  }
}
