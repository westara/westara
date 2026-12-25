import "server-only";

import type { OperatorAuditAction } from "@/lib/ops/operator-audit";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { scheduleServerAfter } from "@/lib/server-after";

/** Log once when an ops page is opened (non-blocking via Next.js `after()`). */
export async function logOpsPageView(
  actorUserId: string,
  action: OperatorAuditAction,
  metadata?: Record<string, unknown>,
): Promise<void> {
  if (process.env.NODE_ENV === "test" || process.env.VITEST === "true") {
    await recordOperatorAudit({
      actorUserId,
      action,
      metadata,
    });
    return;
  }
  scheduleServerAfter(`ops.page_view.${action}`, () =>
    recordOperatorAudit({
      actorUserId,
      action,
      metadata,
    }),
  );
}
