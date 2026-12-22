import "server-only";

import type { OperatorAuditAction } from "@/lib/ops/operator-audit";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";

/** Log once when an ops page is opened (server render). */
export async function logOpsPageView(
  actorUserId: string,
  action: OperatorAuditAction,
  metadata?: Record<string, unknown>,
): Promise<void> {
  await recordOperatorAudit({
    actorUserId,
    action,
    metadata,
  });
}
