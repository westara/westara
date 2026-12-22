import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.fn();
const dismissWhatsNewRelease = vi.fn();
const consumeUserRateLimit = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/auth/api-response", () => ({
  unauthorizedJson: (requestId?: string) =>
    Response.json(
      { error: "Unauthorized", ...(requestId ? { requestId } : {}) },
      { status: 401 },
    ),
}));

vi.mock("@/lib/captain/whats-new/whats-new-service", () => ({
  dismissFromPublicChangelog: (input: unknown) => {
    if (
      input &&
      typeof input === "object" &&
      (input as { releaseId?: unknown }).releaseId === "2026-10-23-live"
    ) {
      return { ok: true as const, releaseId: "2026-10-23-live" };
    }
    return { ok: false as const };
  },
  dismissWhatsNewRelease: (...args: unknown[]) =>
    dismissWhatsNewRelease(...args),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeUserRateLimit: (...args: unknown[]) => consumeUserRateLimit(...args),
  isRateLimitExceededError: () => false,
}));

vi.mock("@/lib/api/request-id-shared", () => ({
  resolveRequestId: () => "req-whats-new-dismiss",
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: () => undefined },
}));

vi.mock("@/lib/api/map-api-error", () => ({
  jsonApiError: (body: unknown, status: number) =>
    Response.json(body, { status }),
}));

describe("POST /api/whats-new/dismiss", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue("user-1");
    consumeUserRateLimit.mockResolvedValue(undefined);
    dismissWhatsNewRelease.mockResolvedValue(undefined);
  });

  it("returns 401 when signed out", async () => {
    getApiUserId.mockResolvedValue(null);
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/whats-new/dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ releaseId: "2026-10-23-live" }),
      }),
    );
    expect(res.status).toBe(401);
    expect(dismissWhatsNewRelease).not.toHaveBeenCalled();
  });

  it("stores one dismiss for a LIVE release", async () => {
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/whats-new/dismiss", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ releaseId: "2026-10-23-live" }),
      }),
    );
    expect(res.status).toBe(200);
    expect(consumeUserRateLimit).toHaveBeenCalledWith(
      "user-1",
      "whats_new_dismiss",
    );
    expect(dismissWhatsNewRelease).toHaveBeenCalledWith({
      userId: "user-1",
      releaseId: "2026-10-23-live",
    });
  });
});
