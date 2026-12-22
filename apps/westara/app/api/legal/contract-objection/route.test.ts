import { beforeEach, describe, expect, it, vi } from "vitest";

import { createContractObjectionToken } from "@/lib/billing/contract-objection-token";

const consumeAuthRateLimit = vi.fn();
const recordContractObjection = vi.fn();

class AuthRateLimitError extends Error {}

vi.mock("@/lib/auth/throttle", () => ({
  AuthRateLimitError,
  consumeAuthRateLimit: (...a: unknown[]) => consumeAuthRateLimit(...a),
}));
vi.mock("@/lib/billing/contract-request-adapters", () => ({
  productionContractRequestDeps: () => ({}),
}));
vi.mock("@/lib/billing/contract-request-execution", () => ({
  recordContractObjection: (...a: unknown[]) => recordContractObjection(...a),
}));
vi.mock("@/lib/env", () => ({ authSecret: () => "test-secret" }));

const ID = "0f0f0f0f-1111-4222-8333-444444444444";
const DAY = 24 * 60 * 60 * 1000;

function token(expiresAt = new Date(Date.now() + DAY), id = ID) {
  return createContractObjectionToken(id, expiresAt, "test-secret");
}

async function post(body: unknown) {
  const { POST } = await import("./route");
  return POST(
    new Request("http://localhost/api/legal/contract-objection", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("POST /api/legal/contract-objection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    consumeAuthRateLimit.mockResolvedValue(undefined);
    recordContractObjection.mockResolvedValue({
      ok: true,
      outcome: "reverted",
    });
  });

  it("valid token → records the objection for the signed request id", async () => {
    const res = await post({ token: token() });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, outcome: "reverted" });
    expect(recordContractObjection).toHaveBeenCalledWith(ID, {});
  });

  it("replay → neutral 'recorded', no state revealed", async () => {
    recordContractObjection.mockResolvedValue({
      ok: true,
      outcome: "recorded",
    });
    const res = await post({ token: token() });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.outcome).toBe("recorded");
    expect(JSON.stringify(body)).not.toMatch(/already|reverted|blocked/);
  });

  it("subscription already ended → 'ended' (ops restores, no double charge)", async () => {
    recordContractObjection.mockResolvedValue({ ok: true, outcome: "ended" });
    const res = await post({ token: token() });
    expect((await res.json()).outcome).toBe("ended");
  });

  it("expired token → 410 EXPIRED, nothing recorded", async () => {
    const res = await post({ token: token(new Date(Date.now() - 1000)) });
    expect(res.status).toBe(410);
    expect((await res.json()).code).toBe("EXPIRED");
    expect(recordContractObjection).not.toHaveBeenCalled();
  });

  it("tampered token → 400 INVALID, nothing recorded", async () => {
    const t = token();
    const parts = t.split(".");
    expect(parts).toHaveLength(4);
    const sig = parts[3] ?? "";
    // Deterministic: zero the whole HMAC. A one-char flip can be a no-op when the
    // chosen substitute already matches the second-to-last byte (CI flake).
    const zeros = "0".repeat(Math.max(sig.length, 16));
    parts[3] = zeros === sig ? "A".repeat(Math.max(sig.length, 16)) : zeros;
    const flipped = parts.join(".");
    expect(flipped).not.toBe(t);
    const res = await post({ token: flipped });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("INVALID");
    expect(recordContractObjection).not.toHaveBeenCalled();
  });

  it("token signed with another secret → 400", async () => {
    const other = createContractObjectionToken(
      ID,
      new Date(Date.now() + DAY),
      "other-secret",
    );
    const res = await post({ token: other });
    expect(res.status).toBe(400);
    expect(recordContractObjection).not.toHaveBeenCalled();
  });

  it("unknown request id → 400 INVALID (same as a bad link)", async () => {
    recordContractObjection.mockResolvedValue({ ok: false, code: "NOT_FOUND" });
    const res = await post({ token: token() });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("INVALID");
  });

  it("bad body → 400; rate limited → 429", async () => {
    expect((await post("not json")).status).toBe(400);
    expect((await post({})).status).toBe(400);
    consumeAuthRateLimit.mockRejectedValue(new AuthRateLimitError("x"));
    expect((await post({ token: token() })).status).toBe(429);
    expect(recordContractObjection).not.toHaveBeenCalled();
  });
});
