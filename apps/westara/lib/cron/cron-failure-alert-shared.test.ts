import { describe, expect, it } from "vitest";

import { buildCronFailureWebhookPayload } from "@/lib/cron/cron-failure-alert-shared";

describe("buildCronFailureWebhookPayload", () => {
  it("builds a generic JSON webhook body", () => {
    const payload = buildCronFailureWebhookPayload({
      cronPath: "/api/prices/refresh",
      action: "cron.prices_refresh",
      error: "timeout",
      durationMs: 1200,
      occurredAt: "2026-07-12T10:00:00.000Z",
    });

    expect(payload.kind).toBe("cron_failure");
    expect(payload.title).toContain("cron.prices_refresh");
    expect(payload.cronPath).toBe("/api/prices/refresh");
    expect(payload.error).toBe("timeout");
  });
});
