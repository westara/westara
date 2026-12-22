import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.fn();
const unauthorizedJson = vi.fn((requestId?: string) =>
  Response.json(
    { error: "Unauthorized", ...(requestId ? { requestId } : {}) },
    { status: 401 },
  ),
);
const recordAiAnswerFeedback = vi.fn();

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: () => getApiUserId(),
}));

vi.mock("@/lib/auth/api-response", () => ({
  unauthorizedJson: (requestId?: string) => unauthorizedJson(requestId),
}));

vi.mock("@/lib/captain/ai/ai-answer-feedback", () => ({
  recordAiAnswerFeedback: (...args: unknown[]) =>
    recordAiAnswerFeedback(...args),
}));

vi.mock("@/lib/api/request-id-shared", () => ({
  resolveRequestId: () => "req-test-ai-feedback",
}));

vi.mock("@/lib/api/map-api-error", () => ({
  jsonApiError: (body: unknown, status: number) =>
    Response.json(body, { status }),
  mapApiError: () =>
    Response.json(
      {
        error: "Could not save feedback.",
        code: "INTERNAL",
        requestId: "req-test-ai-feedback",
      },
      { status: 500 },
    ),
}));

/** Body open Übersicht clients still POST: sanitizer JSON with a null reason. */
const LEGACY_OVERVIEW_UP = {
  task: "overview_insights",
  rating: "up",
  fingerprintHash: "7cade915",
  toolNames: [],
  reasonCategory: null,
};

describe("POST /api/ai/feedback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue("user-1");
    recordAiAnswerFeedback.mockResolvedValue(undefined);
  });

  it("returns 401 when signed out", async () => {
    getApiUserId.mockResolvedValue(null);
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/ai/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(LEGACY_OVERVIEW_UP),
      }),
    );
    expect(res.status).toBe(401);
    expect(recordAiAnswerFeedback).not.toHaveBeenCalled();
  });

  it("records an Übersicht up vote that still sends reasonCategory null", async () => {
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/ai/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(LEGACY_OVERVIEW_UP),
      }),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok?: boolean };
    expect(json.ok).toBe(true);
    expect(recordAiAnswerFeedback).toHaveBeenCalledWith("user-1", {
      task: "overview_insights",
      rating: "up",
      fingerprintHash: "7cade915",
      toolNames: [],
      reasonCategory: null,
    });
  });

  it("records a down vote with a reason category", async () => {
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/ai/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "overview_insights",
          rating: "down",
          fingerprintHash: "7cade915",
          reasonCategory: "not_helpful",
        }),
      }),
    );
    expect(res.status).toBe(200);
    expect(recordAiAnswerFeedback).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({
        rating: "down",
        reasonCategory: "not_helpful",
      }),
    );
  });

  it("rejects an unknown task", async () => {
    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/ai/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task: "help",
          rating: "up",
          fingerprintHash: "7cade915",
        }),
      }),
    );
    expect(res.status).toBe(400);
    expect(recordAiAnswerFeedback).not.toHaveBeenCalled();
  });
});
