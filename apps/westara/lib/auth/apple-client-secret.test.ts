import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("mintAppleClientSecret", () => {
  it("mints an ES256 JWT with kid and 20-minute exp", async () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    vi.stubEnv("APPLE_CLIENT_ID", "com.westara.signin");
    vi.stubEnv("APPLE_TEAM_ID", "TEAMID12");
    vi.stubEnv("APPLE_KEY_ID", "KEYID12345");
    vi.stubEnv("APPLE_PRIVATE_KEY", pem.replace(/\n/g, "\\n"));

    const { mintAppleClientSecret, APPLE_CLIENT_SECRET_TTL_SEC } = await import(
      "./apple-client-secret"
    );
    const now = 1_700_000_000;
    const jwt = mintAppleClientSecret(now);
    const [headerB64, payloadB64, sig] = jwt.split(".");
    expect(sig?.length).toBeGreaterThan(20);
    const header = JSON.parse(
      Buffer.from(headerB64 ?? "", "base64url").toString("utf8"),
    ) as { alg: string; kid: string };
    const payload = JSON.parse(
      Buffer.from(payloadB64 ?? "", "base64url").toString("utf8"),
    ) as {
      iss: string;
      sub: string;
      aud: string;
      iat: number;
      exp: number;
    };
    expect(header).toEqual({ alg: "ES256", kid: "KEYID12345" });
    expect(payload.iss).toBe("TEAMID12");
    expect(payload.sub).toBe("com.westara.signin");
    expect(payload.aud).toBe("https://appleid.apple.com");
    expect(payload.iat).toBe(now);
    expect(payload.exp).toBe(now + APPLE_CLIENT_SECRET_TTL_SEC);
    expect(APPLE_CLIENT_SECRET_TTL_SEC).toBe(20 * 60);
  });

  it("returns a different JWT when called twice (no singleton snapshot)", async () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    vi.stubEnv("APPLE_CLIENT_ID", "com.westara.signin");
    vi.stubEnv("APPLE_TEAM_ID", "TEAMID12");
    vi.stubEnv("APPLE_KEY_ID", "KEYID12345");
    vi.stubEnv(
      "APPLE_PRIVATE_KEY",
      privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    );
    const { mintAppleClientSecret } = await import("./apple-client-secret");
    const a = mintAppleClientSecret(1_700_000_000);
    const b = mintAppleClientSecret(1_700_000_030);
    expect(a).not.toBe(b);
  });

  it("installs an enumerable getter (not a snapshot string)", async () => {
    const { defineAppleClientSecretGetter } = await import(
      "./apple-client-secret"
    );
    const target: { clientSecret?: string } = { clientSecret: "snapshot" };
    defineAppleClientSecretGetter(target);
    const desc = Object.getOwnPropertyDescriptor(target, "clientSecret");
    expect(desc?.get).toEqual(expect.any(Function));
    expect(desc?.enumerable).toBe(true);
    expect(typeof desc?.value).toBe("undefined");
  });

  it("getter returns empty string when mint fails", async () => {
    vi.stubEnv("APPLE_CLIENT_ID", "com.westara.signin");
    vi.stubEnv("APPLE_TEAM_ID", "TEAMID12");
    vi.stubEnv("APPLE_KEY_ID", "KEYID12345");
    vi.stubEnv("APPLE_PRIVATE_KEY", "not-a-pem");
    const { defineAppleClientSecretGetter } = await import(
      "./apple-client-secret"
    );
    const target: { clientSecret?: string } = {};
    defineAppleClientSecretGetter(target);
    expect(target.clientSecret).toBe("");
  });
});
