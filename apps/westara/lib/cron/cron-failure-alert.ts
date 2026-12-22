import "server-only";

import { buildCronFailureWebhookPayload } from "@/lib/cron/cron-failure-alert-shared";
import { recordCronAlertSent } from "@/lib/cron/cron-run-audit";
import {
  type CronRunAuditAction,
  cronActionForPath,
} from "@/lib/cron/cron-run-audit-shared";
import { postWebhookJson } from "@/lib/cron/webhook-post";
import { logger } from "@/lib/logger";

export type CronFailureAlertInput = {
  cronPath: string;
  error: string;
  durationMs: number;
};

/** Optional HTTPS webhook alert when a cron job records failure. */
export async function notifyCronFailure(
  input: CronFailureAlertInput,
): Promise<void> {
  const webhookUrl = process.env.CRON_FAILURE_WEBHOOK_URL?.trim();
  if (!webhookUrl) return;

  const action = (cronActionForPath(input.cronPath) ?? input.cronPath) as
    | CronRunAuditAction
    | string;
  const occurredAt = new Date().toISOString();
  const payload = buildCronFailureWebhookPayload({
    cronPath: input.cronPath,
    action: String(action),
    error: input.error,
    durationMs: input.durationMs,
    occurredAt,
  });

  let dispatched = false;
  try {
    dispatched = await postWebhookJson(webhookUrl, payload);
  } catch (error) {
    logger.error("cron.failure_alert.dispatch_failed", {
      cronPath: input.cronPath,
      message: error instanceof Error ? error.message : String(error),
    });
  }

  try {
    await recordCronAlertSent({
      cronPath: input.cronPath,
      cronAction: String(action),
      dispatched,
      error: input.error,
      durationMs: input.durationMs,
    });
  } catch {
    // Alert audit is best-effort — failure row already recorded.
  }

  logger.info("cron.failure_alert.sent", {
    cronPath: input.cronPath,
    action,
    dispatched,
  });
}
