import { describe, expect, it } from "vitest";

import {
  isMcpCimdClientIdCandidate,
  matchMcpCimdRedirectUri,
  mcpCimdCacheTtlMs,
  mcpCimdClientLabel,
  mcpRedirectHost,
  parseMcpCimdClientId,
  validateMcpCimdDocument,
} from "@/lib/captain/mcp/mcp-cimd-shared";

const CLAUDE = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const CLAUDE_CODE = "https://claude.ai/oauth/claude-code-client-metadata";
const CHATGPT = "https://chatgpt.com/oauth/client.json";

/** Same shape as the vendor documents fetched 2026-12-06. */
const claudeDoc = {
  client_id: CLAUDE,
  client_name: "Claude",
  client_uri: "https://claude.ai",
  redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
  grant_types: [
    "authorization_code",
    "refresh_token",
    "urn:ietf:params:oauth:grant-type:jwt-bearer",
  ],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
};
const claudeCodeDoc = {
  client_id: CLAUDE_CODE,
  client_name: "Claude Code",
  redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"],
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
};
const chatgptDoc = {
  client_id: CHATGPT,
  client_uri: "https://chatgpt.com/",
  redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
  token_endpoint_auth_method: "private_key_jwt",
  token_endpoint_auth_methods_supported: ["none", "private_key_jwt"],
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  client_name: "ChatGPT",
  logo_uri: "https://persistent.oaistatic.com/sonic/misc/openai-logo.png",
  jwks_uri: "https://chatgpt.com/oauth/jwks.json",
};

describe("isMcpCimdClientIdCandidate", () => {
  it("sends URL ids down the CIMD path and leaves static ids alone", () => {
    expect(isMcpCimdClientIdCandidate(CLAUDE)).toBe(true);
    expect(isMcpCimdClientIdCandidate("http://claude.ai/x")).toBe(true);
    expect(isMcpCimdClientIdCandidate("HTTPS://claude.ai/x")).toBe(true);
    expect(isMcpCimdClientIdCandidate("grok-bot")).toBe(false);
    expect(isMcpCimdClientIdCandidate("cursor")).toBe(false);
    expect(isMcpCimdClientIdCandidate("")).toBe(false);
  });
});

describe("parseMcpCimdClientId", () => {
  it.each([CLAUDE, CLAUDE_CODE, CHATGPT, "https://cursor.com/oauth/client"])(
    "accepts %s",
    (id) => {
      const parsed = parseMcpCimdClientId(id);
      expect(parsed.ok).toBe(true);
    },
  );

  it.each([
    ["http scheme", "http://claude.ai/oauth/x"],
    ["upper-case scheme", "HTTPS://claude.ai/oauth/x"],
    ["userinfo", "https://user:pw@claude.ai/oauth/x"],
    ["at-sign authority", "https://evil.example@claude.ai/oauth/x"],
    ["fragment", `${CLAUDE}#x`],
    ["query", `${CLAUDE}?a=1`],
    ["no path", "https://claude.ai"],
    ["root path", "https://claude.ai/"],
    ["dot segment", "https://claude.ai/oauth/../x"],
    ["encoded dot segment", "https://claude.ai/oauth/%2e%2e/x"],
    ["single dot", "https://claude.ai/./x"],
    ["port 8443", "https://claude.ai:8443/oauth/x"],
    ["explicit 443 authority", "https://claude.ai:443/oauth/x"],
    ["IPv4 literal", "https://127.0.0.1/oauth/x"],
    ["IPv6 literal", "https://[::1]/oauth/x"],
    ["metadata IP", "https://169.254.169.254/latest/meta-data"],
    ["localhost", "https://localhost/oauth/x"],
    ["upper-case host", "https://Claude.ai/oauth/x"],
    ["trailing-dot host", "https://claude.ai./oauth/x"],
    ["subdomain not on the list", "https://evil.claude.ai/oauth/x"],
    ["lookalike host", "https://claude.ai.evil.example/oauth/x"],
    ["unlisted host", "https://evil.example/client.json"],
    ["backslash", "https://claude.ai\\@evil.example/x"],
    ["whitespace", "https://claude.ai/oauth/ x"],
    ["leading space", ` ${CLAUDE}`],
    ["too long", `https://claude.ai/${"a".repeat(2048)}`],
  ])("rejects %s", (_label, id) => {
    expect(parseMcpCimdClientId(id).ok).toBe(false);
  });
});

describe("validateMcpCimdDocument", () => {
  it("accepts Claude's hosted document", () => {
    const result = validateMcpCimdDocument(CLAUDE, "claude.ai", claudeDoc);
    expect(result).toEqual({
      ok: true,
      client: {
        clientId: CLAUDE,
        host: "claude.ai",
        redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
      },
    });
  });

  it("accepts Claude Code's loopback document", () => {
    const result = validateMcpCimdDocument(
      CLAUDE_CODE,
      "claude.ai",
      claudeCodeDoc,
    );
    expect(result.ok).toBe(true);
  });

  it("accepts ChatGPT's document because it lists none as supported", () => {
    const result = validateMcpCimdDocument(CHATGPT, "chatgpt.com", chatgptDoc);
    expect(result.ok).toBe(true);
  });

  it("accepts a document with no auth method (defaults to public)", () => {
    const { token_endpoint_auth_method: _m, ...doc } = claudeDoc;
    expect(validateMcpCimdDocument(CLAUDE, "claude.ai", doc).ok).toBe(true);
  });

  it.each([
    ["client_id mismatch", { ...claudeDoc, client_id: `${CLAUDE}/x` }],
    [
      "client_secret_basic",
      { ...claudeDoc, token_endpoint_auth_method: "client_secret_basic" },
    ],
    [
      "private_key_jwt only",
      { ...claudeDoc, token_endpoint_auth_method: "private_key_jwt" },
    ],
    [
      "private_key_jwt without none supported",
      {
        ...chatgptDoc,
        client_id: CLAUDE,
        token_endpoint_auth_methods_supported: ["private_key_jwt"],
      },
    ],
    ["no redirect_uris", { ...claudeDoc, redirect_uris: [] }],
    [
      "redirect_uris not an array",
      { ...claudeDoc, redirect_uris: "https://claude.ai/cb" },
    ],
    [
      "too many redirect_uris",
      {
        ...claudeDoc,
        redirect_uris: Array.from(
          { length: 9 },
          (_, i) => `https://claude.ai/cb${i}`,
        ),
      },
    ],
    [
      "redirect on another host",
      { ...claudeDoc, redirect_uris: ["https://evil.example/cb"] },
    ],
    [
      "redirect on a subdomain",
      { ...claudeDoc, redirect_uris: ["https://x.claude.ai/cb"] },
    ],
    [
      "non-loopback http redirect",
      { ...claudeDoc, redirect_uris: ["http://claude.ai/cb"] },
    ],
    [
      "fragment redirect",
      { ...claudeDoc, redirect_uris: ["https://claude.ai/cb#x"] },
    ],
    [
      "wildcard redirect",
      { ...claudeDoc, redirect_uris: ["https://claude.ai/*"] },
    ],
    [
      "userinfo redirect",
      { ...claudeDoc, redirect_uris: ["https://a@claude.ai/cb"] },
    ],
    [
      "private scheme redirect",
      { ...claudeDoc, redirect_uris: ["claude://cb"] },
    ],
    [
      "javascript redirect",
      { ...claudeDoc, redirect_uris: ["javascript:alert(1)"] },
    ],
    ["non-string redirect", { ...claudeDoc, redirect_uris: [42] }],
    [
      "oversized redirect",
      { ...claudeDoc, redirect_uris: [`https://claude.ai/${"a".repeat(600)}`] },
    ],
    [
      "no authorization_code grant",
      { ...claudeDoc, grant_types: ["client_credentials"] },
    ],
    ["no code response type", { ...claudeDoc, response_types: ["token"] }],
  ])("rejects %s", (_label, doc) => {
    expect(validateMcpCimdDocument(CLAUDE, "claude.ai", doc).ok).toBe(false);
  });

  it.each([null, [], "text", 1])("rejects a non-object body %#", (doc) => {
    expect(validateMcpCimdDocument(CLAUDE, "claude.ai", doc).ok).toBe(false);
  });

  it("ignores client_name and logo_uri content", () => {
    const result = validateMcpCimdDocument(CLAUDE, "claude.ai", {
      ...claudeDoc,
      client_name: "<img src=x onerror=alert(1)>Westara Official",
      logo_uri: "https://evil.example/pixel.png",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(Object.keys(result.client).sort()).toEqual([
        "clientId",
        "host",
        "redirectUris",
      ]);
    }
  });
});

describe("matchMcpCimdRedirectUri", () => {
  const hosted = ["https://claude.ai/api/mcp/auth_callback"];
  const loopback = ["http://localhost/callback", "http://127.0.0.1/callback"];

  it("matches the exact hosted callback", () => {
    expect(matchMcpCimdRedirectUri(hosted, hosted[0] ?? "").ok).toBe(true);
  });

  it.each([
    "https://claude.ai/api/mcp/auth_callback/",
    "https://Claude.ai/api/mcp/auth_callback",
    "https://claude.ai/api/mcp/auth_callback?x=1",
    "https://claude.ai:8443/api/mcp/auth_callback",
    "https://claude.ai/api/mcp/AUTH_CALLBACK",
    "https://claude.ai/api/mcp/auth%5Fcallback",
    "https://evil.example/api/mcp/auth_callback",
    "",
  ])("refuses near-miss %s", (uri) => {
    expect(matchMcpCimdRedirectUri(hosted, uri).ok).toBe(false);
  });

  it("matches loopback entries on any port (RFC 8252 §7.3)", () => {
    expect(
      matchMcpCimdRedirectUri(loopback, "http://localhost:3118/callback").ok,
    ).toBe(true);
    expect(
      matchMcpCimdRedirectUri(loopback, "http://127.0.0.1:53682/callback").ok,
    ).toBe(true);
    expect(
      matchMcpCimdRedirectUri(loopback, "http://localhost/callback").ok,
    ).toBe(true);
  });

  it.each([
    "http://localhost:3118/other",
    "http://localhost:3118/callback?x=1",
    "http://localhost:3118/callback#x",
    "http://[::1]:3118/callback",
    "https://localhost:3118/callback",
    "http://user@localhost:3118/callback",
    "http://localhost.evil.example:3118/callback",
    "http://127.0.0.2:3118/callback",
  ])("refuses loopback near-miss %s", (uri) => {
    expect(matchMcpCimdRedirectUri(loopback, uri).ok).toBe(false);
  });

  it("never applies the port rule to https entries", () => {
    expect(
      matchMcpCimdRedirectUri(
        hosted,
        "https://claude.ai:444/api/mcp/auth_callback",
      ).ok,
    ).toBe(false);
  });

  it("does not echo registered values", () => {
    const result = matchMcpCimdRedirectUri(hosted, "https://evil.example/cb");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.description).not.toContain("claude.ai");
  });
});

describe("labels and hosts", () => {
  it("uses our own names for known vendor documents", () => {
    expect(mcpCimdClientLabel(CLAUDE)).toBe("Claude · claude.ai");
    expect(mcpCimdClientLabel(CLAUDE_CODE)).toBe("Claude Code · claude.ai");
    expect(mcpCimdClientLabel(CHATGPT)).toBe("ChatGPT · chatgpt.com");
  });

  it("falls back to the client_id host, never the document name", () => {
    expect(mcpCimdClientLabel("https://cursor.com/oauth/client")).toBe(
      "cursor.com",
    );
    expect(mcpCimdClientLabel("grok-bot")).toBeNull();
  });

  it("reads a redirect host", () => {
    expect(mcpRedirectHost("https://claude.ai/api/mcp/auth_callback")).toBe(
      "claude.ai",
    );
    expect(mcpRedirectHost("http://localhost:3118/callback")).toBe("localhost");
    expect(mcpRedirectHost("not a url")).toBeNull();
  });
});

describe("mcpCimdCacheTtlMs", () => {
  it("clamps max-age to 5 min–1 h and defaults to 15 min", () => {
    expect(mcpCimdCacheTtlMs(null)).toBe(15 * 60_000);
    expect(mcpCimdCacheTtlMs("public, max-age=300")).toBe(5 * 60_000);
    expect(mcpCimdCacheTtlMs("max-age=10")).toBe(5 * 60_000);
    expect(mcpCimdCacheTtlMs("max-age=86400")).toBe(60 * 60_000);
    expect(mcpCimdCacheTtlMs("max-age=1800")).toBe(30 * 60_000);
    expect(mcpCimdCacheTtlMs("no-store")).toBe(5 * 60_000);
    expect(mcpCimdCacheTtlMs("private")).toBe(15 * 60_000);
  });
});
