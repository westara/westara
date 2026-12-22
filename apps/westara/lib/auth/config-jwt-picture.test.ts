import type { JWT } from "next-auth/jwt";
import { encode } from "next-auth/jwt";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The jwt callback runs DB lookups on sign-in; stub only those so the real
// callback from config.ts runs end to end. No DB, no network.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/auth-db", () => ({ getAuthDb: () => ({}) }));
vi.mock("@auth/drizzle-adapter", () => ({ DrizzleAdapter: () => ({}) }));
vi.mock("@/lib/auth/token-version", () => ({
  getUserTokenVersion: vi.fn(async () => 3),
  getLiveUserTokenVersion: vi.fn(async () => 3),
  normalizeJwtTokenVersion: (v: unknown) => v,
}));
vi.mock("@/lib/auth/two-factor", () => ({
  isCaptainTwoFactorEnabled: vi.fn(async () => "disabled"),
}));
vi.mock("@/lib/auth/captain-sessions", () => ({
  attachCaptainSessionOnSignIn: vi.fn(async (token: JWT) => {
    token.sid = "00000000-0000-4000-8000-000000000000";
  }),
  enforceCaptainSessionJwt: vi.fn(async () => undefined),
}));

const { getAuthOptions } = await import("@/lib/auth/config");

// ~50k-char base64 data URL, like a compressed uploaded avatar in users.image.
const AVATAR_DATA_URL = `data:image/jpeg;base64,${"A".repeat(50_000)}`;
const SECRET = "vitest-jwt-picture-secret";

function jwtCallback() {
  const cb = getAuthOptions().callbacks?.jwt;
  if (!cb) throw new Error("jwt callback missing");
  return cb;
}

describe("auth jwt callback — avatar never enters the session cookie (494)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("drops picture on Google sign-in and keeps the encoded token small", async () => {
    const user = {
      id: "user-1",
      name: "Mario",
      email: "captain@example.com",
      image: AVATAR_DATA_URL,
      emailVerified: null,
    };
    // NextAuth's OAuth callback builds this default token from the DB user.
    const token: JWT = {
      name: user.name,
      email: user.email,
      picture: user.image,
      sub: user.id,
    };
    const out = await jwtCallback()({
      token,
      user,
      account: {
        provider: "google",
        type: "oauth",
        providerAccountId: "g-1",
      },
      trigger: "signIn",
    } as Parameters<ReturnType<typeof jwtCallback>>[0]);

    expect(out).not.toHaveProperty("picture");
    expect(out.sub).toBe("user-1");
    expect(out.email).toBe("captain@example.com");
    expect(out.name).toBe("Mario");
    expect(out.tokenVersion).toBe(3);

    const encoded = await encode({ token: out, secret: SECRET });
    expect(encoded.length).toBeLessThan(4096);

    // Control: the same claims with picture would blow past Vercel's 32 KB header.
    const withPicture = await encode({
      token: { ...out, picture: AVATAR_DATA_URL },
      secret: SECRET,
    });
    expect(withPicture.length).toBeGreaterThan(32 * 1024);
  });

  it("re-issues an existing oversized token without picture on refresh", async () => {
    const token: JWT = {
      sub: "user-1",
      email: "captain@example.com",
      picture: AVATAR_DATA_URL,
      tokenVersion: 3,
    };
    const out = await jwtCallback()({
      token,
      trigger: "update",
    } as unknown as Parameters<ReturnType<typeof jwtCallback>>[0]);

    expect(out).not.toHaveProperty("picture");
    expect(out.sub).toBe("user-1");
    const encoded = await encode({ token: out, secret: SECRET });
    expect(encoded.length).toBeLessThan(4096);
  });
});
