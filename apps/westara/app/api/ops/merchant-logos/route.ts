import { z } from "zod";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk } from "@/lib/auth/api-response";
import {
  addMerchantLogoPhrase,
  deleteRejectedMerchantLogo,
  loadMerchantLogoOpsReport,
  loadMerchantLogoQueue,
  pinMerchantLogoByDomain,
  setMerchantCategoryLock,
  setMerchantLogoVerdict,
} from "@/lib/ops/merchant-logo-ops";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireOpsApiAccess } from "@/lib/ops/saas-ops-guard";

export const dynamic = "force-dynamic";

const labelHashSchema = z.string().regex(/^[a-f0-9]{64}$/, "Unknown label.");

const patchSchema = z.union([
  z.strictObject({
    phrase: z.string().trim().min(1).max(80),
    domain: z.string().trim().min(1).max(200),
  }),
  z.strictObject({
    domain: z.string().trim().min(1).max(200),
  }),
  z.strictObject({
    labelHash: labelHashSchema,
    verdict: z.enum(["pinned", "rejected"]),
    domain: z.string().max(200).optional(),
  }),
  z.strictObject({
    labelHash: labelHashSchema,
    category: z.string().max(80),
  }),
]);

/** Logo.dev posture plus the cleaned-name queue. No booking line. */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  try {
    const [report, queue] = await Promise.all([
      loadMerchantLogoOpsReport(),
      loadMerchantLogoQueue(),
    ]);
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.merchant_logos_view",
      metadata: {
        status: report.status,
        secretConfigured: report.secretConfigured,
        transactionConfigured: report.transactionConfigured,
        cacheAvailable: report.cacheAvailable,
        readyCount: report.readyCount,
        missingCount: report.missingCount,
        otherCount: report.otherCount,
        queueCount: queue.length,
      },
    });
    return jsonOk({ report, queue }, requestId);
  } catch (err) {
    console.error("[api/ops/merchant-logos]", err);
    return jsonError("Could not load Logo.dev posture", 500, { requestId });
  }
}

const deleteSchema = z.strictObject({
  labelHash: labelHashSchema,
});

/** Remove a rejected name so a later booking can ask Logo.dev again. */
export async function DELETE(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  let body: z.infer<typeof deleteSchema>;
  try {
    body = deleteSchema.parse(await request.json());
  } catch (err) {
    const message =
      err instanceof z.ZodError
        ? (err.issues[0]?.message ?? "Invalid decision.")
        : "Invalid JSON";
    return jsonError(message, 400, { requestId });
  }

  try {
    const result = await deleteRejectedMerchantLogo(body.labelHash);
    if (!result.ok) {
      return jsonError(result.error, result.status, { requestId });
    }
    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.merchant_logos_update",
      metadata: {
        labelHash: body.labelHash,
        label: result.label,
        verdict: "deleted",
      },
    });
    return jsonOk({ ok: true }, requestId);
  } catch (err) {
    console.error("[api/ops/merchant-logos]", err);
    return jsonError("Could not delete that name.", 500, { requestId });
  }
}

/** Pin a cleaned name to a domain, or reject it so bookings keep the category tile. */
export async function PATCH(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await requireOpsApiAccess("platform:health", { requestId });
  if (userId instanceof Response) return userId;

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await request.json());
  } catch (err) {
    const message =
      err instanceof z.ZodError
        ? (err.issues[0]?.message ?? "Invalid decision.")
        : "Invalid JSON";
    return jsonError(message, 400, { requestId });
  }

  try {
    if (!("labelHash" in body) && "phrase" in body) {
      const result = await addMerchantLogoPhrase(body);
      if (!result.ok) {
        return jsonError(result.error, result.status, { requestId });
      }
      await recordOperatorAudit({
        actorUserId: userId,
        action: "ops.merchant_logos_update",
        metadata: {
          domain: result.domain,
          label: result.label,
          verdict: "pinned",
        },
      });
      return jsonOk(
        { ok: true, label: result.label, domain: result.domain },
        requestId,
      );
    }

    if (!("labelHash" in body)) {
      const result = await pinMerchantLogoByDomain(body.domain);
      if (!result.ok) {
        return jsonError(result.error, result.status, { requestId });
      }
      await recordOperatorAudit({
        actorUserId: userId,
        action: "ops.merchant_logos_update",
        metadata: {
          domain: result.domain,
          label: result.label,
          verdict: "pinned",
        },
      });
      return jsonOk(
        { ok: true, label: result.label, domain: result.domain },
        requestId,
      );
    }

    if ("category" in body) {
      const result = await setMerchantCategoryLock(body);
      if (!result.ok) {
        return jsonError(result.error, result.status, { requestId });
      }
      await recordOperatorAudit({
        actorUserId: userId,
        action: "ops.merchant_logos_update",
        metadata: {
          labelHash: body.labelHash,
          category: result.category,
          label: result.label,
        },
      });
      return jsonOk({ ok: true }, requestId);
    }

    const result = await setMerchantLogoVerdict(body);
    if (!result.ok) {
      return jsonError(result.error, result.status, { requestId });
    }

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.merchant_logos_update",
      metadata: {
        labelHash: body.labelHash,
        verdict: result.verdict,
        domain: result.domain,
        label: result.label,
      },
    });

    return jsonOk({ ok: true }, requestId);
  } catch (err) {
    console.error("[api/ops/merchant-logos]", err);
    const message =
      body && "phrase" in body
        ? "Could not save that name."
        : body && !("labelHash" in body)
          ? "Could not fetch that domain."
          : "Could not save that decision.";
    return jsonError(message, 500, { requestId });
  }
}
