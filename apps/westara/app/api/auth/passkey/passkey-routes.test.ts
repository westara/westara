import { beforeEach, describe, expect, it, vi } from "vitest";

const startPasskeySignIn = vi.hoisted(() => vi.fn());
const verifyPasskeySignIn = vi.hoisted(() => vi.fn());
const consumeAuthRateLimit = vi.hoisted(() => vi.fn());
const browser = vi.hoisted(() => ({ cookie: "" }));
const ops = vi.hoisted(() => ({ passkeysEnabled: null as boolean | null }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (browser.cookie ? { value: browser.cookie } : undefined),
  }),
}));
vi.mock("@/lib/auth/passkey-sign-in", () => ({
  startPasskeySignIn,
  verifyPasskeySignIn,
}));
vi.mock("@/lib/auth/throttle", () => {
  class AuthRateLimitError extends Error {}
  return { AuthRateLimitError, consumeAuthRateLimit };
});

vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  peekPlatformRuntimeSettings: () => ({
    flags: { passkeysEnabled: ops.passkeysEnabled },
  }),
  withPlatformPolicy: async (fn: () => unknown) => fn(),
}));

const { AuthRateLimitError } = await import("@/lib/auth/throttle");
const { POST: options } = await import("@/app/api/auth/passkey/options/route");
const { POST: verify } = await import("@/app/api/auth/passkey/verify/route");

const ORIGIN = "https://app.example.com";
const KEY = "k".repeat(43);
const RESPONSE = {
  id: "abc",
  rawId: "abc",
  type: "public-key",
  clientExtensionResults: {},
  response: {
    clientDataJSON: "e30",
    authenticatorData: "AA",
    signature: "AA",
    userHandle: "AA",
  },
};

const post = (path: string, body?: unknown) =>
  new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { "x-forwarded-host": "evil.test", origin: "https://evil.test" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const askOptions = () => options(post("/api/auth/passkey/options"));
const answer = (body: unknown = { response: RESPONSE }) =>
  verify(post("/api/auth/passkey/verify", body));

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("NEXTAUTH_URL", ORIGIN);
  vi.stubEnv("DEPLOYMENT_MODE", "saas");
  ops.passkeysEnabled = null;
  consumeAuthRateLimit.mockResolvedValue(undefined);
  startPasskeySignIn.mockResolvedValue({ challenge: "c" });
  verifyPasskeySignIn.mockResolvedValue("one-time-token");
  browser.cookie = KEY;
});

describe("while Ops has passkeys off", () => {
  it("hands out no challenge and takes no answer, until they are back on", async () => {
    ops.passkeysEnabled = false;
    const asked = await askOptions();
    expect(asked.status).toBe(404);
    expect(await asked.json()).toMatchObject({ code: "PASSKEY_UNAVAILABLE" });
    // A page left open may still hold a challenge from before.
    const answered = await answer();
    expect(answered.status).toBe(400);
    expect(await answered.json()).toMatchObject({ code: "INVALID_PASSKEY" });
    expect(startPasskeySignIn).not.toHaveBeenCalled();
    expect(verifyPasskeySignIn).not.toHaveBeenCalled();

    ops.passkeysEnabled = true;
    expect((await askOptions()).status).toBe(200);
    expect((await answer()).status).toBe(200);
  });
});

describe("POST /api/auth/passkey/options", () => {
  it("uses the configured host, never one from the request", async () => {
    const res = await askOptions();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ options: { challenge: "c" } });
    expect(startPasskeySignIn).toHaveBeenCalledWith({
      browserKey: KEY,
      rp: { id: "app.example.com", origin: ORIGIN, name: "Westara" },
    });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("gives a new browser its own key, out of reach of scripts", async () => {
    browser.cookie = "short";
    const cookie = (await askOptions()).headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(
      /^westara\.passkey=[\w-]{43}; Path=\/api; Max-Age=300; HttpOnly; SameSite=Strict/,
    );
  });

  it("says so where passkeys cannot work", async () => {
    vi.stubEnv("NEXTAUTH_URL", "http://192.168.1.20:3003");
    vi.stubEnv("AUTH_URL", "");
    const res = await askOptions();
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ code: "PASSKEY_UNAVAILABLE" });
  });

  it("stops at the rate limit before it stores anything", async () => {
    consumeAuthRateLimit.mockRejectedValue(new AuthRateLimitError(1));
    const res = await askOptions();
    expect(res.status).toBe(429);
    expect(startPasskeySignIn).not.toHaveBeenCalled();
  });
});

describe("POST /api/auth/passkey/verify", () => {
  it("swaps a good answer for a one-time token", async () => {
    const res = await answer();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ token: "one-time-token" });
    expect(verifyPasskeySignIn).toHaveBeenCalledWith(
      expect.objectContaining({ browserKey: KEY }),
    );
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("gives one answer for every passkey that does not work", async () => {
    verifyPasskeySignIn.mockResolvedValue(null);
    const refused = await answer();
    vi.stubEnv("NEXTAUTH_URL", "http://10.0.0.1");
    vi.stubEnv("AUTH_URL", "");
    const noHost = await answer();
    for (const res of [refused, noHost]) {
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ code: "INVALID_PASSKEY" });
    }
  });

  it("does not look at a good answer once the tries are spent", async () => {
    consumeAuthRateLimit.mockRejectedValue(new AuthRateLimitError(1));
    const res = await answer();
    expect(res.status).toBe(429);
    expect(verifyPasskeySignIn).not.toHaveBeenCalled();
  });

  it("refuses anything that is not a passkey answer", async () => {
    for (const body of ["{", {}, { response: { id: "a" } }, null]) {
      expect((await answer(body)).status).toBe(400);
    }
    expect(verifyPasskeySignIn).not.toHaveBeenCalled();
  });
});
