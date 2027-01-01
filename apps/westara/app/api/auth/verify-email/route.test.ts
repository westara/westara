import { beforeEach, describe, expect, it, vi } from "vitest";

const verify = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/email-verification", () => ({ verifyEmailToken: verify }));
const limit = vi.hoisted(() => ({ full: "", counted: [] as string[][] }));
vi.mock("@/lib/auth/throttle", () => {
  class AuthRateLimitError extends Error {}
  return {
    AuthRateLimitError,
    consumeAuthRateLimit: async (scope: string, key: string) => {
      if (limit.full === scope) throw new AuthRateLimitError();
      limit.counted.push([scope, key]);
    },
    retryAfterMinutes: () => 15,
  };
});

import { POST } from "./route";

const LINK = { email: "mia@example.com", token: "a".repeat(64) };

async function post(body: unknown) {
  const res = await POST(
    new Request("https://app.example/api/auth/verify-email", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, code: (await res.json()).code };
}

beforeEach(() => {
  verify.mockReset().mockResolvedValue("confirmed");
  Object.assign(limit, { full: "", counted: [] });
});

describe("POST /api/auth/verify-email", () => {
  // Counted afterwards, many guesses at once would all pass the check.
  it("counts a password before trying it", async () => {
    verify.mockImplementation(async () => {
      expect(limit.counted).toContainEqual(["login_account", LINK.email]);
      return "wrong_password";
    });
    expect(await post({ ...LINK, password: "guess" })).toEqual({
      status: 400,
      code: "WRONG_PASSWORD",
    });
    expect(limit.counted).toHaveLength(2);
  });

  it("leaves the sign-in budget alone without a password", async () => {
    expect((await post({ ...LINK, withoutPassword: true })).status).toBe(200);
    expect(limit.counted.map(([scope]) => scope)).toEqual(["verify_email"]);
  });

  it.each(["verify_email", "login_account"])(
    "stops when %s is used up",
    async (scope) => {
      limit.full = scope;
      expect(await post({ ...LINK, password: "guess" })).toEqual({
        status: 429,
        code: "RATE_LIMIT",
      });
      expect(verify).not.toHaveBeenCalled();
    },
  );
});
