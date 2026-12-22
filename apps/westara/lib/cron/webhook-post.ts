import "server-only";

import {
  isWebhookPostUrl,
  type WebhookPostPayload,
} from "@/lib/cron/webhook-post-shared";

const WEBHOOK_POST_TIMEOUT_MS = 10_000;

export async function postWebhookJson(
  webhookUrl: string,
  payload: WebhookPostPayload,
): Promise<boolean> {
  if (!isWebhookPostUrl(webhookUrl)) return false;

  const res = await fetch(webhookUrl.trim(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(WEBHOOK_POST_TIMEOUT_MS),
  });

  return res.ok;
}
