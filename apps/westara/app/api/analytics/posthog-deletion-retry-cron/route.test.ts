import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const retry = vi.fn(async () => ({
  due: 1,
  deleted: 1,
  failed: 0,
  skipped: 0,
  alerting: 0,
}));
vi.mock("@/lib/analytics/posthog-person-delete", () => ({
  retryQueuedPosthogDeletions: () => retry(),
}));
vi.mock("@/lib/cron/cron-run-handler", () => ({
  runCronJob: async (i: { handler: () => Promise<unknown> }) => i.handler(),
}));
const authorized = vi.fn(() => true);
vi.mock("@/lib/cron-auth", () => ({ isCronAuthorized: () => authorized() }));
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/observability/report-exception", () => ({
  reportException: vi.fn(),
}));

import { POST } from "./route";

describe("posthog deletion retry cron", () => {
  it("rejects unauthorized calls", async () => {
    authorized.mockReturnValueOnce(false);
    const res = await POST(
      new Request("http://x/api/analytics/posthog-deletion-retry-cron"),
    );
    expect(res.status).toBe(401);
    expect(retry).not.toHaveBeenCalled();
  });
  it("runs the retry and returns counts", async () => {
    const res = await POST(
      new Request("http://x/api/analytics/posthog-deletion-retry-cron"),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ result: { deleted: 1 } });
  });
});
