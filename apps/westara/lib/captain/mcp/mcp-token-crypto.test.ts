import { describe, expect, it } from "vitest";
import {
  isMcpScope,
  MCP_SCOPES,
  parseMcpScopes,
  serializeMcpScopes,
} from "@/lib/captain/mcp/mcp-shared";
import {
  generateMcpFamilyId,
  hashMcpToken,
  mcpAuthorizationCodeMatchesRedirect,
  mcpHashEquals,
  mcpPkceChallengePlain,
  mcpPkceChallengeS256,
  sealMcpAuthorizationCode,
  verifyMcpPkceChallenge,
} from "@/lib/captain/mcp/mcp-token-crypto";

describe("mcp token hashing", () => {
  it("hashes the same token to the same digest", () => {
    expect(hashMcpToken("abc")).toBe(hashMcpToken("abc"));
  });

  it("hashes different tokens to different digests", () => {
    expect(hashMcpToken("abc")).not.toBe(hashMcpToken("abd"));
  });

  it("never leaks the raw token", () => {
    expect(hashMcpToken("super-secret-token")).not.toContain(
      "super-secret-token",
    );
  });

  it("compares digests", () => {
    const digest = hashMcpToken("abc");
    expect(mcpHashEquals(digest, hashMcpToken("abc"))).toBe(true);
    expect(mcpHashEquals(digest, hashMcpToken("abd"))).toBe(false);
    expect(mcpHashEquals(digest, "short")).toBe(false);
  });
});

describe("authorization code redirect binding", () => {
  const redirect = "https://grok.com/connectors-oauth-exchange-code/";

  it("stores only a hash of the redirect and compares that hash", () => {
    const code = sealMcpAuthorizationCode(redirect);
    const encoded = Buffer.from(redirect, "utf8").toString("base64url");
    const padded = Buffer.from(redirect, "utf8").toString("base64");
    const dot = code.indexOf(".");
    const hash = code.slice(dot + 1);

    expect(dot).toBeGreaterThan(0);
    expect(code.lastIndexOf(".")).toBe(dot);
    expect(hash).toBe(hashMcpToken(redirect));
    expect(code).not.toContain(redirect);
    expect(code).not.toContain(encoded);
    expect(code).not.toContain(padded);
    expect(Buffer.from(hash, "utf8").toString("utf8")).not.toContain(redirect);
    expect(Buffer.from(hash, "base64url").toString("utf8")).not.toContain(
      "grok.com",
    );
    expect(mcpAuthorizationCodeMatchesRedirect(code, redirect)).toBe(true);
    expect(mcpAuthorizationCodeMatchesRedirect(code, `${redirect}/`)).toBe(
      false,
    );
    expect(mcpAuthorizationCodeMatchesRedirect("legacy-code", redirect)).toBe(
      false,
    );

    const swapped = `${code.slice(0, dot)}.${encoded}`;
    expect(swapped).not.toBe(code);
    expect(mcpAuthorizationCodeMatchesRedirect(swapped, redirect)).toBe(false);
    expect(
      mcpAuthorizationCodeMatchesRedirect(
        swapped,
        "https://evil.test/callback",
      ),
    ).toBe(false);
  });
});

describe("mcp PKCE", () => {
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";

  it("derives the S256 challenge from the verifier", () => {
    // RFC 7636 appendix B.
    expect(mcpPkceChallengeS256(verifier)).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("verifies a matching S256 challenge", () => {
    const challenge = mcpPkceChallengeS256(verifier);
    expect(
      verifyMcpPkceChallenge({ method: "S256", challenge, verifier }),
    ).toBe(true);
  });

  it("rejects a wrong verifier", () => {
    const challenge = mcpPkceChallengeS256(verifier);
    expect(
      verifyMcpPkceChallenge({ method: "S256", challenge, verifier: "wrong" }),
    ).toBe(false);
  });

  it("verifies a plain challenge", () => {
    expect(
      verifyMcpPkceChallenge({
        method: "plain",
        challenge: mcpPkceChallengePlain(verifier),
        verifier,
      }),
    ).toBe(true);
  });

  it("rejects plain when the server demands S256", () => {
    expect(
      verifyMcpPkceChallenge({
        method: "plain",
        challenge: verifier,
        verifier,
        s256Only: true,
      }),
    ).toBe(false);
  });

  it("rejects an unknown method", () => {
    expect(
      verifyMcpPkceChallenge({ method: "md5", challenge: "x", verifier: "x" }),
    ).toBe(false);
  });
});

describe("mcp scopes", () => {
  it("knows its own scopes", () => {
    for (const scope of MCP_SCOPES) {
      expect(isMcpScope(scope)).toBe(true);
    }
    expect(isMcpScope("budget.unknown.read")).toBe(false);
  });

  it("parses a space separated scope string", () => {
    expect(parseMcpScopes("budget.summary.read budget.rules.read")).toEqual([
      "budget.summary.read",
      "budget.rules.read",
    ]);
  });

  it("drops unknown scopes", () => {
    expect(parseMcpScopes("budget.summary.read not.a.scope")).toEqual([
      "budget.summary.read",
    ]);
  });

  it("handles an empty scope string", () => {
    expect(parseMcpScopes("")).toEqual([]);
    expect(parseMcpScopes(null)).toEqual([]);
  });

  it("round-trips through serialize", () => {
    const scopes = ["budget.summary.read", "budget.contracts.read"] as const;
    expect(parseMcpScopes(serializeMcpScopes(scopes))).toEqual([...scopes]);
  });
});

describe("mcp token family id", () => {
  it("is a uuid", () => {
    const familyId = generateMcpFamilyId();
    expect(familyId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(familyId).not.toBe(generateMcpFamilyId());
  });
});
