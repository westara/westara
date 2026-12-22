import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Route through the REAL verifier + cookie issuer; only settings, fetch and
// the cookie jar are faked.
const settingsMeta = vi.hoisted(() => vi.fn());
const cookieSet = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ set: cookieSet, get: () => undefined }),
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  getPlatformRuntimeSettingsMeta: (...args: unknown[]) => settingsMeta(...args),
  peekPlatformRuntimeSettings: () => null,
}));
vi.mock("@/lib/observability/report-exception", () => ({
  reportWarning: vi.fn(),
}));
vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

import { POST } from "@/app/api/auth/turnstile/route";

function req() {
  return new Request("http://localhost/api/auth/turnstile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: "tok", action: "magic_link" }),
  });
}

describe("POST /api/auth/turnstile (real verifier)", () => {
  beforeEach(() => {
    vi.stubEnv("E2E_SKIP_RATE_LIMITS", "");
    vi.stubEnv("TURNSTILE_SECRET", "secret");
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
    vi.stubEnv("TURNSTILE_HOSTNAMES", "app.westara.io");
    vi.stubEnv("AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("NEXTAUTH_SECRET", "x".repeat(32));
    settingsMeta.mockReset();
    settingsMeta.mockResolvedValue({});
    cookieSet.mockReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("siteverify HTTP 500 → 503, no pass cookie", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("err", { status: 500 })),
    );
    const res = await POST(req());
    expect(res.status).toBe(503);
    expect(((await res.json()) as { code: string }).code).toBe(
      "TURNSTILE_UNAVAILABLE",
    );
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it("siteverify network throw → 503, no pass cookie", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ECONNRESET");
      }),
    );
    const res = await POST(req());
    expect(res.status).toBe(503);
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it("rejected challenge stays 403, no pass cookie", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ success: false, "error-codes": ["invalid-input"] }),
      ),
    );
    const res = await POST(req());
    expect(res.status).toBe(403);
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it("settings read failing at cookie issuance → 503, no pass cookie", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          success: true,
          action: "magic_link",
          hostname: "app.westara.io",
        }),
      ),
    );
    settingsMeta
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error("cold"));
    const res = await POST(req());
    expect(res.status).toBe(503);
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it("valid challenge → 200 and pass cookie", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          success: true,
          action: "magic_link",
          hostname: "app.westara.io",
        }),
      ),
    );
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(cookieSet).toHaveBeenCalledTimes(1);
  });
});
