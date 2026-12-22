import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.fn();
const unauthorizedJson = vi.fn((requestId?: string) =>
  Response.json(
    { error: "Unauthorized", ...(requestId ? { requestId } : {}) },
    { status: 401 },
  ),
);
const upsertWhatsNewVote = vi.fn();
const consumeUserRateLimit = vi.fn();
const loggerError = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/auth/api-response", () => ({
  unauthorizedJson: (requestId?: string) => unauthorizedJson(requestId),
}));

vi.mock("@/lib/captain/whats-new/whats-new-service", () => ({
  voteFromPublicChangelog: (input: unknown) => {
    if (!input || typeof input !== "object") return { ok: false as const };
    const body = input as {
      releaseId?: unknown;
      updateId?: unknown;
      value?: unknown;
      comment?: unknown;
    };
    if (body.releaseId !== "2026-10-23-live" || body.updateId !== "neu:0") {
      return { ok: false as const };
    }
    if (body.value !== "up" && body.value !== "down") {
      return { ok: false as const };
    }
    const comment =
      typeof body.comment === "string" ? body.comment.trim() : null;
    return {
      ok: true as const,
      vote: {
        releaseId: "2026-10-23-live",
        updateId: "neu:0",
        value: body.value,
        comment: comment ? comment : null,
      },
    };
  },
  upsertWhatsNewVote: (...args: unknown[]) => upsertWhatsNewVote(...args),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeUserRateLimit: (...args: unknown[]) => consumeUserRateLimit(...args),
  isRateLimitExceededError: (err: unknown) =>
    err instanceof Error && err.name === "RateLimitExceededError",
}));

vi.mock("@/lib/api/request-id-shared", () => ({
  resolveRequestId: () => "req-whats-new-vote",
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: (...args: unknown[]) => loggerError(...args) },
}));

vi.mock("@/lib/api/map-api-error", () => ({
  jsonApiError: (body: unknown, status: number) =>
    Response.json(body, { status }),
}));

describe("POST /api/whats-new/vote", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue("user-1");
    consumeUserRateLimit.mockResolvedValue(undefined);
    upsertWhatsNewVote.mockResolvedValue(undefined);
  });

  it("returns 401 when signed out", async () => {
    getApiUserId.mockResolvedValue(null);
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/whats-new/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          releaseId: "2026-10-23-live",
          updateId: "neu:0",
          value: "up",
        }),
      }),
    );
    expect(res.status).toBe(401);
    expect(upsertWhatsNewVote).not.toHaveBeenCalled();
  });

  it("rejects a vote that is not a LIVE bullet", async () => {
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/whats-new/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          releaseId: "coming-item",
          updateId: "neu:0",
          value: "up",
          comment: "do not store",
        }),
      }),
    );
    expect(res.status).toBe(400);
    expect(upsertWhatsNewVote).not.toHaveBeenCalled();
  });

  it("upserts the trimmed vote and does not log the comment", async () => {
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/whats-new/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          releaseId: "2026-10-23-live",
          updateId: "neu:0",
          value: "down",
          comment: "  private note  ",
        }),
      }),
    );
    expect(res.status).toBe(200);
    expect(consumeUserRateLimit).toHaveBeenCalledWith(
      "user-1",
      "whats_new_vote",
    );
    expect(upsertWhatsNewVote).toHaveBeenCalledWith({
      userId: "user-1",
      releaseId: "2026-10-23-live",
      updateId: "neu:0",
      value: "down",
      comment: "private note",
    });
    upsertWhatsNewVote.mockRejectedValueOnce(new Error("db"));
    const failed = await POST(
      new Request("http://localhost/api/whats-new/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          releaseId: "2026-10-23-live",
          updateId: "neu:0",
          value: "up",
          comment: "private note",
        }),
      }),
    );
    expect(failed.status).toBe(500);
    expect(JSON.stringify(loggerError.mock.calls)).not.toContain(
      "private note",
    );
    const source = readFileSync(
      path.join(import.meta.dirname, "route.ts"),
      "utf8",
    );
    const loggerCalls =
      source.match(/logger\.(error|info|warn|debug)\([\s\S]*?\)/g) ?? [];
    expect(loggerCalls.length).toBeGreaterThan(0);
    for (const call of loggerCalls) {
      expect(call).not.toMatch(/comment/);
    }
  });
});
