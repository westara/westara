import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.fn();
const askHelpGuide = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/captain/help/help-guide-ask", () => ({
  askHelpGuide: (...args: unknown[]) => askHelpGuide(...args),
}));

vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestLocale: async () => "en",
}));

vi.mock("@/lib/api/request-id-shared", () => ({
  REQUEST_ID_HEADER: "x-request-id",
  resolveRequestId: () => "req-test-help-ask",
}));

vi.mock("@/lib/rate-limit", () => ({
  isRateLimitExceededError: (err: unknown) =>
    err instanceof Error && err.name === "RateLimitExceededError",
}));

function post(body: string) {
  return new Request("http://localhost/api/help/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

describe("POST /api/help/ask", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue("user-1");
    askHelpGuide.mockResolvedValue({ status: "no_match" });
  });

  it("returns 401 when signed out", async () => {
    getApiUserId.mockResolvedValue(null);
    const { POST } = await import("./route");
    const res = await POST(
      post(JSON.stringify({ question: "renew bank access" })),
    );
    expect(res.status).toBe(401);
    expect(askHelpGuide).not.toHaveBeenCalled();
  });

  it("rejects a short question", async () => {
    const { POST } = await import("./route");
    const res = await POST(post(JSON.stringify({ question: "bank" })));
    expect(res.status).toBe(400);
    expect(askHelpGuide).not.toHaveBeenCalled();
  });

  it("returns the guide result", async () => {
    askHelpGuide.mockResolvedValue({
      status: "articles",
      sources: [{ id: "ais-troubleshoot", question: "Renew access" }],
    });
    const { POST } = await import("./route");
    const res = await POST(
      post(JSON.stringify({ question: "renew expired bank access" })),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { status?: string; requestId?: string };
    expect(json.status).toBe("articles");
    expect(json.requestId).toBe("req-test-help-ask");
    expect(askHelpGuide).toHaveBeenCalledWith({
      userId: "user-1",
      locale: "en",
      question: "renew expired bank access",
    });
  });

  it("maps a rate limit to 429", async () => {
    const limited = new Error("limited");
    limited.name = "RateLimitExceededError";
    askHelpGuide.mockRejectedValue(limited);
    const { POST } = await import("./route");
    const res = await POST(
      post(JSON.stringify({ question: "renew expired bank access" })),
    );
    expect(res.status).toBe(429);
    const json = (await res.json()) as { code?: string };
    expect(json.code).toBe("RATE_LIMITED");
  });
});
