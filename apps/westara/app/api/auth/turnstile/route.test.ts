import { beforeEach, describe, expect, it, vi } from "vitest";

const verifyTurnstileToken = vi.hoisted(() => vi.fn());
const issueTurnstilePassCookie = vi.hoisted(() => vi.fn());
const reportWarning = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth/turnstile", () => ({
  TURNSTILE_INFRA_FAILURE_REASONS: new Set([
    "siteverify_http",
    "siteverify_error",
  ]),
  verifyTurnstileToken: (...args: unknown[]) => verifyTurnstileToken(...args),
  issueTurnstilePassCookie: (...args: unknown[]) =>
    issueTurnstilePassCookie(...args),
}));
vi.mock("@/lib/observability/report-exception", () => ({
  reportWarning: (...args: unknown[]) => reportWarning(...args),
}));
vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import { POST } from "@/app/api/auth/turnstile/route";

function req(body: unknown) {
  return new Request("http://localhost/api/auth/turnstile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/turnstile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("issues the pass cookie when verification passes", async () => {
    verifyTurnstileToken.mockResolvedValue({ ok: true });
    const res = await POST(req({ token: "t", action: "magic_link" }));
    expect(res.status).toBe(200);
    expect(issueTurnstilePassCookie).toHaveBeenCalled();
  });

  it("returns 403 when verification fails", async () => {
    verifyTurnstileToken.mockResolvedValue({
      ok: false,
      reason: "invalid_token",
    });
    const res = await POST(req({ token: "t" }));
    expect(res.status).toBe(403);
  });

  it("maps a cold settings load throw to 503 with user copy", async () => {
    verifyTurnstileToken.mockRejectedValue(new Error("settings cold"));
    const res = await POST(req({ token: "t" }));
    expect(res.status).toBe(503);
    const json = (await res.json()) as { error: string; code: string };
    expect(json.code).toBe("TURNSTILE_UNAVAILABLE");
    expect(json.error).toMatch(/temporarily unavailable/i);
    expect(json.error).not.toContain("settings cold");
    expect(issueTurnstilePassCookie).not.toHaveBeenCalled();
    expect(reportWarning).toHaveBeenCalled();
  });

  it.each(["siteverify_http", "siteverify_error"])(
    "maps verifier %s (infra) to 503, no pass cookie",
    async (reason) => {
      verifyTurnstileToken.mockResolvedValue({ ok: false, reason });
      const res = await POST(req({ token: "t" }));
      expect(res.status).toBe(503);
      const json = (await res.json()) as { code: string };
      expect(json.code).toBe("TURNSTILE_UNAVAILABLE");
      expect(issueTurnstilePassCookie).not.toHaveBeenCalled();
    },
  );

  it.each(["success_false", "action_mismatch", "hostname_mismatch"])(
    "keeps rejected challenge %s at 403",
    async (reason) => {
      verifyTurnstileToken.mockResolvedValue({ ok: false, reason });
      const res = await POST(req({ token: "t" }));
      expect(res.status).toBe(403);
      expect(issueTurnstilePassCookie).not.toHaveBeenCalled();
    },
  );

  it("maps a cookie-issuance settings read failure to 503", async () => {
    verifyTurnstileToken.mockResolvedValue({ ok: true });
    issueTurnstilePassCookie.mockRejectedValue(new Error("settings cold"));
    const res = await POST(req({ token: "t" }));
    expect(res.status).toBe(503);
    const json = (await res.json()) as { error: string; code: string };
    expect(json.code).toBe("TURNSTILE_UNAVAILABLE");
    expect(json.error).not.toContain("settings cold");
  });
});
