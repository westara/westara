import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const isSaaS = vi.fn(() => true);
const buildBotDigest = vi.fn();
const consumeBotDigestBudget = vi.fn();
const recordBotDigestRead = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/deployment/mode", () => ({ isSaaS: () => isSaaS() }));
vi.mock("@/lib/ops/bot-digest", () => ({
  buildBotDigest: () => buildBotDigest(),
  consumeBotDigestBudget: (...a: unknown[]) => consumeBotDigestBudget(...a),
  recordBotDigestRead: (...a: unknown[]) => recordBotDigestRead(...a),
}));

import { GET } from "@/app/api/ops/bot-digest/route";

const TOKEN = "unit-test-only-not-a-real-token";
const HASH = createHash("sha256").update(TOKEN).digest("hex");

function req(auth?: string) {
  return new Request("https://westara.test/api/ops/bot-digest", {
    headers: auth
      ? { authorization: auth, "x-forwarded-for": "203.0.113.7" }
      : {},
  });
}

describe("GET /api/ops/bot-digest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isSaaS.mockReturnValue(true);
    consumeBotDigestBudget.mockResolvedValue(true);
    buildBotDigest.mockResolvedValue({ version: 1 });
    vi.stubEnv("OPS_BOT_DIGEST_TOKEN_SHA256", HASH);
    vi.stubEnv(
      "OPS_BOT_DIGEST_RL_SECRET",
      "unit-test-only-secret-0123456789abcdef",
    );
  });
  afterEach(() => vi.unstubAllEnvs());

  it("404 when env is unset", async () => {
    vi.stubEnv("OPS_BOT_DIGEST_TOKEN_SHA256", "");
    const res = await GET(req(`Bearer ${TOKEN}`));
    expect(res.status).toBe(404);
    expect(buildBotDigest).not.toHaveBeenCalled();
    expect(recordBotDigestRead).not.toHaveBeenCalled();
  });

  it("404 (fail closed) when the rate-limit secret is unset", async () => {
    vi.stubEnv("OPS_BOT_DIGEST_RL_SECRET", "");
    const res = await GET(req(`Bearer ${TOKEN}`));
    expect(res.status).toBe(404);
    expect(consumeBotDigestBudget).not.toHaveBeenCalled();
    expect(recordBotDigestRead).not.toHaveBeenCalled();
  });

  it("404 off the SaaS surface", async () => {
    isSaaS.mockReturnValue(false);
    expect((await GET(req(`Bearer ${TOKEN}`))).status).toBe(404);
  });

  it("401 on wrong or missing token, audited", async () => {
    expect((await GET(req("Bearer wrong"))).status).toBe(401);
    expect((await GET(req())).status).toBe(401);
    expect(buildBotDigest).not.toHaveBeenCalled();
    expect(recordBotDigestRead).toHaveBeenCalledWith(
      expect.any(String),
      "unauthorized",
    );
  });

  it("200 on right token, no-store, audited without the token", async () => {
    const res = await GET(req(`Bearer ${TOKEN}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ digest: { version: 1 } });
    expect(recordBotDigestRead).toHaveBeenCalledWith(expect.any(String), "ok");
    expect(JSON.stringify(recordBotDigestRead.mock.calls)).not.toContain(TOKEN);
    expect(JSON.stringify(recordBotDigestRead.mock.calls)).not.toContain(
      "203.0.113.7",
    );
  });

  it("500 PRIVACY_GUARD when the digest leaks an email key or @ value", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const leaky of [
      { version: 1, support: { email: "x" } },
      { version: 1, deploy: { release: "anna@example.com" } },
    ]) {
      buildBotDigest.mockResolvedValueOnce(leaky);
      const res = await GET(req(`Bearer ${TOKEN}`));
      expect(res.status).toBe(500);
      expect(await res.json()).toMatchObject({ code: "PRIVACY_GUARD" });
    }
    expect(JSON.stringify(spy.mock.calls)).not.toContain("anna@example.com");
    expect(recordBotDigestRead).not.toHaveBeenCalledWith(
      expect.any(String),
      "ok",
    );
    spy.mockRestore();
  });

  it("sets X-Robots-Tag noindex", async () => {
    const res = await GET(req(`Bearer ${TOKEN}`));
    expect(res.headers.get("x-robots-tag")).toContain("noindex");
  });

  it("429 when rate limited", async () => {
    consumeBotDigestBudget.mockResolvedValue(false);
    const res = await GET(req(`Bearer ${TOKEN}`));
    expect(res.status).toBe(429);
    expect(buildBotDigest).not.toHaveBeenCalled();
  });
});
