import { z } from "zod";

import { DomainError } from "@/lib/api/domain-error-shared";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { logger } from "@/lib/logger";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import {
  seedPortemonnaieQa,
  undoPortemonnaieQaSeed,
} from "@/lib/ops/portemonnaie-qa-seed";
import { requireSuperAdminApiAccess } from "@/lib/ops/saas-ops-guard";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    action: z.enum(["seed", "undo"]),
    householdId: z.string().uuid(),
    userId: z.string().uuid(),
  })
  .strict();

/**
 * Portemonnaie S5: synthetic QA seed / undo (super-admin only, households on
 * opsQaSeedHouseholdAllowlist() only). Never real personal data. Audited.
 */
export async function POST(req: Request) {
  const requestId = resolveRequestId(req);
  const actorUserId = await requireSuperAdminApiAccess({ requestId });
  if (actorUserId instanceof Response) return actorUserId;

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Invalid input" }, { status: 400 });
  }
  const { action, householdId, userId } = parsed.data;
  try {
    const result =
      action === "seed"
        ? await seedPortemonnaieQa({ householdId, userId })
        : await undoPortemonnaieQaSeed({ householdId, userId });
    await recordOperatorAudit({
      actorUserId,
      action:
        action === "seed"
          ? "ops.portemonnaie_qa_seeded"
          : "ops.portemonnaie_qa_seed_undone",
      entityType: "user",
      entityId: userId,
      metadata: { householdId, ...result },
    });
    return Response.json({ ok: true, action, ...result });
  } catch (err) {
    if (err instanceof DomainError) {
      const status = err.httpStatus ?? 400;
      return Response.json({ error: err.code }, { status });
    }
    logger.error("ops.portemonnaie_qa_seed.failed", {
      action,
      error: err instanceof Error ? err.message : "unknown",
    });
    return Response.json({ error: "Seed failed" }, { status: 500 });
  }
}
