import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.fn();
const unauthorizedJson = vi.fn((requestId?: string) =>
  Response.json(
    { error: "Unauthorized", ...(requestId ? { requestId } : {}) },
    { status: 401 },
  ),
);
const upsertHelpArticleVote = vi.fn();
const consumeUserRateLimit = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/auth/api-response", () => ({
  unauthorizedJson: (requestId?: string) => unauthorizedJson(requestId),
}));

vi.mock("@/lib/captain/help/help-useful-service", () => ({
  upsertHelpArticleVote: (...args: unknown[]) => upsertHelpArticleVote(...args),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeUserRateLimit: (...args: unknown[]) => consumeUserRateLimit(...args),
  isRateLimitExceededError: (err: unknown) =>
    err instanceof Error && err.name === "RateLimitExceededError",
}));

vi.mock("@/lib/api/request-id-shared", () => ({
  resolveRequestId: () => "req-test-help-useful",
}));

vi.mock("@/lib/api/map-api-error", () => ({
  jsonApiError: (body: unknown, status: number) =>
    Response.json(body, { status }),
  mapApiError: () =>
    Response.json(
      { error: "Could not save vote", code: "INTERNAL", requestId: "req-test" },
      { status: 500 },
    ),
}));

describe("POST /api/help/useful", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue("user-1");
    consumeUserRateLimit.mockResolvedValue(undefined);
    upsertHelpArticleVote.mockResolvedValue(undefined);
  });

  it("returns 401 when signed out", async () => {
    getApiUserId.mockResolvedValue(null);
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/help/useful", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: "start-setup-order", value: "yes" }),
      }),
    );
    expect(res.status).toBe(401);
    expect(upsertHelpArticleVote).not.toHaveBeenCalled();
  });

  it("validates body", async () => {
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/help/useful", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: "Bad Id", value: "maybe" }),
      }),
    );
    expect(res.status).toBe(400);
    expect(upsertHelpArticleVote).not.toHaveBeenCalled();
  });

  it("upserts vote and returns ok", async () => {
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/help/useful", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: "start-setup-order", value: "no" }),
      }),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok?: boolean };
    expect(json.ok).toBe(true);
    expect(consumeUserRateLimit).toHaveBeenCalledWith(
      "user-1",
      "help_useful_vote",
    );
    expect(upsertHelpArticleVote).toHaveBeenCalledWith({
      userId: "user-1",
      itemId: "start-setup-order",
      value: "no",
    });
  });
});
