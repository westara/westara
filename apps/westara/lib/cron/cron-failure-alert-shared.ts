/** Client-safe cron failure alert formatting. */

export type CronFailureAlertPayload = {
  cronPath: string;
  action: string;
  error: string;
  durationMs: number;
  occurredAt: string;
};

export function buildCronFailureWebhookPayload(
  payload: CronFailureAlertPayload,
): {
  source: "westara";
  kind: "cron_failure";
  title: string;
  cronPath: string;
  action: string;
  error: string;
  durationMs: number;
  occurredAt: string;
} {
  return {
    source: "westara",
    kind: "cron_failure",
    title: `Cron failed · ${payload.action}`,
    cronPath: payload.cronPath,
    action: payload.action,
    error: payload.error,
    durationMs: payload.durationMs,
    occurredAt: payload.occurredAt,
  };
}
