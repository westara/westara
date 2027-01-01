import { beforeEach, describe, expect, it, vi } from "vitest";

const redeemEmailCode = vi.hoisted(() => vi.fn());
const consumeAuthRateLimit = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ cookie: "", sovereign: false }));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (state.cookie ? { value: state.cookie } : undefined),
  }),
}));
vi.mock("@/lib/auth/email-code", () => ({
  EMAIL_CODE_BROWSER_COOKIE: "westara.email-code",
  expiredEmailCodeBrowserCookie: () => "westara.email-code=; Max-Age=0",
  redeemEmailCode,
}));
vi.mock("@/lib/auth/sovereign-account-gate", () => ({
  sovereignBlocksAuthProvider: () => state.sovereign,
}));
vi.mock("@/lib/auth/throttle", () => {
  class AuthRateLimitError extends Error {}
  return { AuthRateLimitError, consumeAuthRateLimit };
});

const { AuthRateLimitError } = await import("@/lib/auth/throttle");
const { POST } = await import("@/app/api/auth/email-code/route");

const EMAIL = "mia@example.com";
const INVITE = `/invite?token=${"e".repeat(64)}`;

function post(body: unknown) {
  return POST(
    new Request("https://app.example.com/api/auth/email-code", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("POST /api/auth/email-code", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    consumeAuthRateLimit.mockResolvedValue(undefined);
    redeemEmailCode.mockResolvedValue("fresh-token");
    state.cookie = "browser-key";
    state.sovereign = false;
  });

  it("leads a right code through the same last step as the link", async () => {
    const res = await post({
      email: " Mia@Example.com ",
      code: "482913",
      callbackUrl: INVITE,
      signup: "invitation=ABC",
    });
    expect(res.status).toBe(200);
    expect(redeemEmailCode).toHaveBeenCalledWith({
      email: EMAIL,
      code: "482913",
      browserKey: "browser-key",
    });
    const { url } = (await res.json()) as { url: string };
    expect(url.startsWith("/api/auth/callback/email?")).toBe(true);
    const params = new URL(url, "https://app.example.com").searchParams;
    expect(Object.fromEntries(params)).toEqual({
      token: "fresh-token",
      email: EMAIL,
      callbackUrl: INVITE,
      signup: "invitation=ABC",
    });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("never leads to another site", async () => {
    for (const callbackUrl of [
      "https://evil.example/x",
      "//evil.example",
      "/\\evil.example",
    ]) {
      const res = await post({ email: EMAIL, code: "482913", callbackUrl });
      const { url } = (await res.json()) as { url: string };
      expect(new URL(url, "https://a.b").searchParams.get("callbackUrl")).toBe(
        "/bridge",
      );
    }
  });

  it("gives one answer for every code that does not work", async () => {
    redeemEmailCode.mockResolvedValue(null);
    const wrong = await post({ email: EMAIL, code: "000000" });
    state.cookie = "";
    const otherBrowser = await post({ email: EMAIL, code: "482913" });
    const unknown = await post({ email: "nobody@example.com", code: "482913" });
    state.sovereign = true;
    const selfHosted = await post({ email: EMAIL, code: "482913" });
    for (const res of [wrong, otherBrowser, unknown, selfHosted]) {
      expect(res.status).toBe(400);
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(await res.json()).toMatchObject({ code: "INVALID_CODE" });
    }
  });

  it("counts every try by network, address and day before it looks", async () => {
    redeemEmailCode.mockResolvedValue(null);
    await post({ email: EMAIL, code: "000000" });
    expect(consumeAuthRateLimit.mock.calls.map(([scope]) => scope)).toEqual([
      "email_code_ip",
      "email_code",
      "email_code_day",
    ]);
  });

  it("does not look at a right code once the tries are spent", async () => {
    for (const blocked of ["email_code_ip", "email_code", "email_code_day"]) {
      consumeAuthRateLimit.mockImplementation(async (scope: string) => {
        if (scope === blocked) throw new AuthRateLimitError(1);
      });
      const res = await post({ email: EMAIL, code: "482913" });
      expect(res.status).toBe(429);
      expect(await res.json()).toMatchObject({ code: "RATE_LIMITED" });
    }
    expect(redeemEmailCode).not.toHaveBeenCalled();
  });

  it("refuses malformed input without counting it", async () => {
    for (const body of [
      "{",
      [],
      {},
      { email: EMAIL },
      { email: EMAIL, code: 482913 },
      { email: EMAIL, code: "48291" },
      { email: EMAIL, code: "48291a" },
      { email: "nope", code: "482913" },
      { email: EMAIL, code: "482913", token: "x" },
    ]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
    expect(redeemEmailCode).not.toHaveBeenCalled();
  });
});
