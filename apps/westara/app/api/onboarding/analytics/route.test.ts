import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: vi.fn(),
}));

vi.mock("@/lib/onboarding/onboarding-analytics", () => ({
  logOnboardingAnalytics: vi.fn(),
}));

vi.mock("@/lib/onboarding/onboarding-step-persistence", () => ({
  persistOnboardingStep: vi.fn(),
}));

import { POST } from "@/app/api/onboarding/analytics/route";
import { getApiUserId } from "@/lib/auth/session";
import { logOnboardingAnalytics } from "@/lib/onboarding/onboarding-analytics";
import { persistOnboardingStep } from "@/lib/onboarding/onboarding-step-persistence";

function postAnalytics(body: unknown) {
  return POST(
    new Request("http://localhost/api/onboarding/analytics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

describe("POST /api/onboarding/analytics", () => {
  beforeEach(() => {
    vi.mocked(getApiUserId).mockReset();
    vi.mocked(logOnboardingAnalytics).mockReset();
    vi.mocked(logOnboardingAnalytics).mockImplementation(() => undefined);
    vi.mocked(persistOnboardingStep).mockReset();
    vi.mocked(persistOnboardingStep).mockResolvedValue(undefined);
  });

  it("returns 401 when unauthenticated", async () => {
    vi.mocked(getApiUserId).mockResolvedValue(null);

    const response = await postAnalytics({
      event: "onboarding.step_completed",
      step: "focus",
    });

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: "Unauthorized",
      code: "UNAUTHORIZED",
      requestId: expect.any(String),
    });
    expect(logOnboardingAnalytics).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid payload", async () => {
    vi.mocked(getApiUserId).mockResolvedValue("user-1");

    const response = await postAnalytics({
      event: "onboarding.step_completed",
      step: "not-a-step",
    });

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toBeTruthy();
    expect(logOnboardingAnalytics).not.toHaveBeenCalled();
  });

  it("returns 400 for malformed JSON", async () => {
    vi.mocked(getApiUserId).mockResolvedValue("user-1");

    const response = await POST(
      new Request("http://localhost/api/onboarding/analytics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{",
      }),
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "Invalid JSON",
      code: "VALIDATION_ERROR",
      requestId: expect.any(String),
    });
  });

  it("returns 500 when logging fails", async () => {
    vi.mocked(getApiUserId).mockResolvedValue("user-1");
    vi.mocked(logOnboardingAnalytics).mockImplementation(() => {
      throw new Error("log sink unavailable");
    });

    const response = await postAnalytics({
      event: "onboarding.abandoned",
      step: "portfolio",
      totalDurationMs: 4_200,
    });

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: "Failed to record analytics",
      code: "INTERNAL",
      requestId: expect.any(String),
    });
  });

  it("returns ok for valid step_completed payload", async () => {
    vi.mocked(getApiUserId).mockResolvedValue("user-9");

    const response = await postAnalytics({
      event: "onboarding.step_completed",
      step: "focus",
      durationMs: 820,
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(logOnboardingAnalytics).toHaveBeenCalledWith(
      "onboarding.step_completed",
      expect.objectContaining({
        userId: "user-9",
        step: "focus",
        durationMs: 820,
      }),
    );
    expect(persistOnboardingStep).toHaveBeenCalledWith("user-9", "focus");
  });
});
