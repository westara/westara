export type WebhookPostPayload = Record<string, unknown>;

/** Best-effort HTTPS POST for operator webhooks (Slack, n8n, PagerDuty adapters, etc.). */
export function isWebhookPostUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}
