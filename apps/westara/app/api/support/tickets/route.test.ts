import { beforeEach, describe, expect, it, vi } from "vitest";

const getApiUserId = vi.fn();
const consumeUserRateLimit = vi.fn();
const createHelpContactTicket = vi.fn();

vi.mock("@/lib/auth/session", () => ({ getApiUserId }));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getUserLocale: vi.fn(async () => "de"),
}));
vi.mock("@/lib/rate-limit", () => ({
  consumeUserRateLimit,
  isRateLimitExceededError: (e: unknown) =>
    e instanceof Error && e.message === "rate",
}));
vi.mock("@/lib/support/help-contact", () => ({ createHelpContactTicket }));

const { POST } = await import("./route");

function req(body: unknown) {
  return new Request("http://localhost/api/support/tickets", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const valid = {
  category: "question",
  subject: "Import",
  message: "Wie importiere ich eine CSV?",
};

describe("POST /api/support/tickets", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getApiUserId.mockResolvedValue("u1");
    createHelpContactTicket.mockResolvedValue({
      ref: "W-1001",
      duplicate: false,
    });
  });

  it("401 when signed out", async () => {
    getApiUserId.mockResolvedValue(null);
    const res = await POST(req(valid));
    expect(res.status).toBe(401);
  });

  it("400 on invalid input", async () => {
    const res = await POST(req({ ...valid, message: "x" }));
    expect(res.status).toBe(400);
    expect(createHelpContactTicket).not.toHaveBeenCalled();
  });

  it("ignores client-sent identity fields", async () => {
    const res = await POST(
      req({ ...valid, email: "evil@example.com", planId: "family" }),
    );
    expect(res.status).toBe(201);
    expect(createHelpContactTicket).toHaveBeenCalledWith("u1", valid, "de");
    expect(await res.json()).toMatchObject({ ok: true, ref: "W-1001" });
  });

  it("429 when rate limited", async () => {
    consumeUserRateLimit.mockRejectedValueOnce(new Error("rate"));
    const res = await POST(req(valid));
    expect(res.status).toBe(429);
  });
});
