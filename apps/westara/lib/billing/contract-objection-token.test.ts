import { describe, expect, it } from "vitest";

import {
  contractObjectionExpiry,
  createContractObjectionToken,
  verifyContractObjectionToken,
} from "@/lib/billing/contract-objection-token";

const ID = "0f0f0f0f-1111-4222-8333-444444444444";
const NOW = new Date("2026-09-27T10:00:00Z");

describe("objection link token", () => {
  it("round-trips and expires", () => {
    const exp = contractObjectionExpiry(NOW);
    const token = createContractObjectionToken(ID, exp, "secret");
    expect(verifyContractObjectionToken(token, "secret", NOW)).toMatchObject({
      ok: true,
      requestId: ID,
    });
    const after = new Date(exp.getTime() + 1000);
    expect(verifyContractObjectionToken(token, "secret", after)).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("rejects tampering, other secrets and garbage", () => {
    const token = createContractObjectionToken(
      ID,
      contractObjectionExpiry(NOW),
      "secret",
    );
    const other = token.replace(ID, "0f0f0f0f-1111-4222-8333-555555555555");
    for (const bad of [other, `${token}x`, "", "v1.a.b.c", null]) {
      expect(verifyContractObjectionToken(bad, "secret", NOW).ok).toBe(false);
    }
    expect(verifyContractObjectionToken(token, "other", NOW).ok).toBe(false);
  });
});
