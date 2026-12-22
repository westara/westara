import { beforeEach, describe, expect, it, vi } from "vitest";

const purge = vi.fn();
const authorized = vi.fn(() => true);
let recordedMetadata: Record<string, unknown> | undefined;

vi.mock("server-only", () => ({}));

vi.mock("@/lib/captain/mcp/mcp-retention", () => ({
  purgeMcpRetention: () => purge(),
}));

vi.mock("@/lib/cron-auth", () => ({
  isCronAuthorized: () => authorized(),
}));

vi.mock("@/lib/cron/cron-run-handler", () => ({
  runCronJob: async (input: {
    handler: () => Promise<{
      auditDeleted: number;
      tokensDeleted: number;
      limiterDeleted: number;
      limiterCapped: boolean;
      limiterError?: string;
    }>;
    metadata: (result: {
      auditDeleted: number;
      tokensDeleted: number;
      limiterDeleted: number;
      limiterCapped: boolean;
      limiterError?: string;
    }) => Record<string, unknown>;
  }) => {
    const result = await input.handler();
    recordedMetadata = input.metadata(result);
    return result;
  },
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

vi.mock("@/lib/observability/report-exception", () => ({
  reportException: vi.fn(),
}));

import { logger } from "@/lib/logger";

import { maxDuration, POST } from "./route";

describe("mcp retention cron", () => {
  beforeEach(() => {
    purge.mockReset();
    authorized.mockReset();
    authorized.mockReturnValue(true);
    recordedMetadata = undefined;
    purge.mockResolvedValue({
      auditDeleted: 2,
      tokensDeleted: 3,
      limiterDeleted: 4,
      limiterCapped: false,
    });
  });

  it("exports maxDuration 60", () => {
    expect(maxDuration).toBe(60);
  });

  it("rejects a request without cron auth", async () => {
    authorized.mockReturnValue(false);
    const response = await POST(new Request("http://x/api/mcp/retention-cron"));
    expect(response.status).toBe(401);
    expect(purge).not.toHaveBeenCalled();
  });

  it("returns limiterDeleted and records it on the cron metadata", async () => {
    const response = await POST(new Request("http://x/api/mcp/retention-cron"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      cleanup: { limiterDeleted: number; limiterCapped: boolean };
    };
    expect(body.cleanup.limiterDeleted).toBe(4);
    expect(body.cleanup).toMatchObject({ limiterCapped: false });
    expect(recordedMetadata).toEqual({
      auditDeleted: 2,
      tokensDeleted: 3,
      limiterDeleted: 4,
      limiterCapped: false,
    });
    expect(logger.info).toHaveBeenCalledWith(
      "cron.mcp_retention",
      expect.objectContaining({
        limiterDeleted: 4,
        limiterCapped: false,
      }),
    );
  });

  it("records a limiter failure without dropping the other counts", async () => {
    purge.mockResolvedValue({
      auditDeleted: 2,
      tokensDeleted: 3,
      limiterDeleted: 0,
      limiterCapped: false,
      limiterError: "limiter down",
    });
    const response = await POST(new Request("http://x/api/mcp/retention-cron"));
    expect(response.status).toBe(200);
    expect(recordedMetadata).toEqual({
      auditDeleted: 2,
      tokensDeleted: 3,
      limiterDeleted: 0,
      limiterCapped: false,
      limiterError: "limiter down",
    });
  });
});
