import "server-only";

import {
  buildPosthogCapturePayload,
  isPostthogUsHost,
  resolvePosthogHost,
} from "@/lib/analytics/posthog-shared";
import { logger } from "@/lib/logger";

/**
 * Optional PostHog forward for structured server events (billing, onboarding).
 * EU host by default, pseudonymous distinct_id, allowlisted properties, no IP.
 */
export function forwardStructuredAnalyticsEvent(
  event: string,
  properties: Record<string, unknown>,
): void {
  const apiKey = process.env.POSTHOG_API_KEY?.trim();
  if (!apiKey) return;

  const host = resolvePosthogHost();
  // EU data must not leave the EU. A host that points at the US ingestion is
  // a misconfiguration, not a choice.
  if (isPostthogUsHost(host)) {
    logger.error("posthog.us_host_refused", { host });
    return;
  }
  const payload = buildPosthogCapturePayload(apiKey, event, properties);

  void fetch(`${host}/capture/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }).catch(() => {
    /* analytics must not break requests */
  });
}
